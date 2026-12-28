import { randomUUID } from 'node:crypto';
import { getSetting } from '../store.ts';
import { env } from '../../config/env.ts';
import { getInferenceProvider } from '../inference/index.ts';
import type { DetectionBox } from '../inference/types.ts';
import { recognizePlateFromImage } from '../inference/RoboflowWorkflowOcrService.ts';
import { recognizePlatesWithPaddleOcr } from '../ocr/PaddleOcrService.ts';
import { detectLicensePlatesWithYolo11 } from '../inference/Yolo11PlateDetectionService.ts';
import { getCamera } from '../camera/CameraFrameService.ts';
import { PassageTracker, normalizePlate, scoreObservation, type PassageTrack, type TrackerObservation, type TrackAction } from './PassageTracker.ts';
import { ensureCaptureStorage, saveCaptureImages, type SavedCaptureImages } from './CaptureStorageService.ts';
import { getCaptureCount, getCaptureEvent, insertOrUpdateCapture, listCaptureEvents, updateCapture, type CaptureWriteInput } from './DetectionRepository.ts';
import { readImageDimensions } from './imageDimensions.ts';
import type {
  AnalyzeDetectionResult,
  CaptureDirection,
  CaptureSummary,
  DetectionBoxRecord,
  DetectionEventRecord,
  PlateBoxRecord,
  PlateRecognitionRecord,
  PlateResult,
  TrackingSummary,
} from './types.ts';

export type {
  AnalyzeDetectionResult,
  CaptureDirection,
  CaptureSummary,
  DetectionBoxRecord,
  DetectionEventRecord,
  PlateBoxRecord,
  PlateResult,
  TrackingSummary,
} from './types.ts';

type DetectionSettings = {
  confidenceThreshold: number;
  duplicateWindowSeconds: number;
  frameSampleMs: number;
  autoOpenOnAuthorized: boolean;
};

// OCR provider switch:
// true  = local PaddleOCR (crops plate boxes and reads text locally via Python)
// false = Roboflow workflow OCR (uses plate_numbers returned by the Roboflow workflow)
const USE_LOCAL_PADDLE_OCR: boolean = false;

type PlateEntry = {
  box: PlateBoxRecord | null;
  plateNumber: string | null;
  ocrConfidence: number | null;
  detectionConfidence: number | null;
  status: string;
  error?: string;
};

type PlateExtraction = {
  plate: PlateResult;
  entries: PlateEntry[];
  detectorOk: boolean;
  error?: string;
  imageWidth: number;
  imageHeight: number;
};

const tracker = new PassageTracker({
  exitGraceMs: env.trackExitMs,
  cooldownMs: env.trackCooldownMs,
  matchThreshold: env.trackMatchThreshold,
  maxActiveTracks: env.trackMaxActive,
});

// A bounded cache of summaries for duplicate frames (avoids a DB query for every duplicate frame).
const captureSummaryByTrack = new Map<string, CaptureSummary>();
const MAX_SUMMARY_CACHE = 512;

void ensureCaptureStorage();

async function getSettings(): Promise<DetectionSettings> {
  return getSetting<DetectionSettings>('detection', {
    confidenceThreshold: env.confidenceThreshold,
    duplicateWindowSeconds: env.duplicateWindowSeconds,
    frameSampleMs: env.cameraFrameSampleMs,
    autoOpenOnAuthorized: false,
  });
}

function clamp01(n: number) { return Math.max(0, Math.min(1, n)); }

function primaryFromBoxes<T extends { confidence: number }>(boxes: T[]): T | null {
  if (boxes.length === 0) return null;
  return [...boxes].sort((a, b) => b.confidence - a.confidence)[0];
}

export async function getSessionDetectionCount() {
  return getCaptureCount();
}

export function clearSessionDetections() {
  tracker.resetAll();
  captureSummaryByTrack.clear();
}

export function clearRuntimeDetectionState() {
  clearSessionDetections();
}

export async function listDetectionEvents(limit = 50, cameraId?: string) {
  return listCaptureEvents(limit, cameraId);
}

export async function getDetectionEvent(id: string) {
  return getCaptureEvent(id);
}

export function inferCameraDirection(camera: { id?: string | null; name?: string | null } | null | undefined, gateId?: string | null): CaptureDirection {
  const id = String(camera?.id || '').trim().toUpperCase();
  const name = String(camera?.name || '');
  if (id === 'CAM-01' || /\bentrance\b|\bentry\b|\binbound\b/i.test(name)) return 'ENTRY';
  if (id === 'CAM-02' || /\bexit\b|\begress\b|\boutbound\b/i.test(name)) return 'EXIT';
  return gateId === 'GT-02' ? 'EXIT' : 'ENTRY';
}

function normalizeLabel(value: unknown): string {
  return String(value ?? '').trim() || 'License_Plate';
}

function isUnreadableText(value: unknown): boolean {
  return /^unreadable$/i.test(String(value ?? '').trim());
}

function imageDataUrl(buffer: Buffer | null | undefined, mimeType?: string): string | null {
  if (!buffer || buffer.length === 0) return null;
  return `data:${mimeType || 'image/jpeg'};base64,${buffer.toString('base64')}`;
}

function failurePlateExtraction(engine: string, error: string, imageWidth = 0, imageHeight = 0): PlateExtraction {
  return {
    plate: {
      status: 'Recognition Failed',
      plateNumber: null,
      confidence: null,
      boxes: [],
      engine,
      detectionConfidence: null,
      ocrConfidence: null,
      error,
    },
    entries: [],
    detectorOk: false,
    error,
    imageWidth,
    imageHeight,
  };
}

function mapRecognitionBox(box: any): PlateBoxRecord | null {
  if (!box || !(Number(box.width) > 0) || !(Number(box.height) > 0)) return null;
  return {
    x: Number(box.x ?? 0),
    y: Number(box.y ?? 0),
    width: Math.max(0, Number(box.width ?? 0)),
    height: Math.max(0, Number(box.height ?? 0)),
    confidence: clamp01(Number(box.confidence ?? 0)),
    label: normalizeLabel(box.label),
  };
}

async function recognizeBoxesWithPaddle(
  input: { imageBase64: string; mimeType?: string },
  boxes: PlateBoxRecord[],
  engine: string,
): Promise<{ plate: PlateResult; entries: PlateEntry[] }> {
  let paddle: Awaited<ReturnType<typeof recognizePlatesWithPaddleOcr>> | null = null;
  let paddleError: string | null = null;
  try {
    paddle = await recognizePlatesWithPaddleOcr({
      imageBase64: input.imageBase64,
      mimeType: input.mimeType,
      boxes: boxes.map((box) => ({
        x: box.x,
        y: box.y,
        width: box.width,
        height: box.height,
        confidence: box.confidence,
        label: box.label,
      })),
    });
  } catch (error: any) {
    paddleError = error?.message || 'PaddleOCR failed';
  }

  const recognitions = paddle?.recognitions || [];
  const entries: PlateEntry[] = boxes.map((box, index) => {
    const recognition = recognitions[index];
    const plateNumber = recognition?.plateNumber ?? null;
    const status = plateNumber
      ? 'Text Recognized'
      : recognition?.error || paddleError
        ? 'Recognition Failed'
        : 'Plate Detected';
    return {
      box,
      plateNumber,
      ocrConfidence: recognition?.confidence ?? null,
      detectionConfidence: box.confidence,
      status,
      ...(recognition?.error || paddleError ? { error: recognition?.error || paddleError || undefined } : {}),
    };
  });

  const recognizedPlates: PlateRecognitionRecord[] = recognitions.map((recognition) => ({
    plateNumber: recognition.plateNumber,
    confidence: recognition.confidence,
    texts: recognition.texts,
    scores: recognition.scores,
    box: mapRecognitionBox(recognition.box),
    success: recognition.success,
    ...(recognition.error ? { error: recognition.error } : {}),
  }));

  const plate: PlateResult = {
    status: boxes.length > 0 ? 'Plate Detected' : 'No Plate Found',
    plateNumber: null,
    confidence: null,
    boxes,
    engine,
    detectionConfidence: boxes[0]?.confidence ?? null,
    recognizedPlates: recognizedPlates.length > 0 ? recognizedPlates : undefined,
  };

  const firstWithCrop = recognitions.find((recognition) => recognition.cropBase64);
  if (firstWithCrop?.cropBase64) {
    plate.croppedImage = `data:${firstWithCrop.cropMimeType || 'image/jpeg'};base64,${firstWithCrop.cropBase64}`;
  }

  if (paddle?.best?.plateNumber) {
    plate.status = 'Text Recognized';
    plate.plateNumber = paddle.best.plateNumber;
    plate.confidence = paddle.best.confidence;
    plate.ocrConfidence = paddle.best.confidence;
    plate.text = paddle.best.plateNumber;
  } else if (paddleError || (recognitions.length > 0 && recognitions.every((recognition) => !recognition.success))) {
    plate.status = 'Recognition Failed';
    plate.ocrConfidence = null;
    plate.error = paddleError || Array.from(new Set(paddle?.errors || [])).join('; ').slice(0, 500) || 'PaddleOCR failed for all detected plates';
  } else if (boxes.length > 0) {
    plate.status = 'Plate Detected';
    plate.ocrConfidence = null;
    plate.text = null;
  }

  return { plate, entries };
}

async function extractYoloPlate(input: { imageBase64: string; mimeType?: string; confidenceThreshold: number }): Promise<PlateExtraction> {
  try {
    const yolo = await detectLicensePlatesWithYolo11({
      imageBase64: input.imageBase64,
      mimeType: input.mimeType,
      confidenceThreshold: input.confidenceThreshold,
    });
    if (!yolo.success) {
      return failurePlateExtraction('yolo11+paddleocr', yolo.error || 'YOLO11 plate detection failed', yolo.imageWidth || 0, yolo.imageHeight || 0);
    }
    const boxes: PlateBoxRecord[] = yolo.detections
      .filter((detection) => detection.width > 0 && detection.height > 0)
      .map((detection) => ({
        x: Number(detection.x || 0),
        y: Number(detection.y || 0),
        width: Math.max(0, Number(detection.width || 0)),
        height: Math.max(0, Number(detection.height || 0)),
        confidence: clamp01(Number(detection.confidence || 0)),
        label: normalizeLabel(detection.label || 'License_Plate'),
      }));

    if (boxes.length === 0) {
      return {
        plate: {
          status: 'No Plate Found',
          plateNumber: null,
          confidence: null,
          boxes: [],
          engine: 'yolo11+paddleocr',
          detectionConfidence: null,
          ocrConfidence: null,
        },
        entries: [],
        detectorOk: true,
        imageWidth: yolo.imageWidth || 0,
        imageHeight: yolo.imageHeight || 0,
      };
    }

    const { plate, entries } = await recognizeBoxesWithPaddle(input, boxes, 'yolo11+paddleocr');
    return {
      plate,
      entries,
      detectorOk: true,
      imageWidth: yolo.imageWidth || 0,
      imageHeight: yolo.imageHeight || 0,
    };
  } catch (error: any) {
    return failurePlateExtraction('yolo11+paddleocr', error?.message || 'YOLO11 plate detection failed');
  }
}

function extractWorkflowPlate(input: { imageBase64: string; mimeType?: string }): Promise<PlateExtraction> {
  return (async () => {
    try {
      const workflow = await recognizePlateFromImage({ imageBase64: input.imageBase64, mimeType: input.mimeType });
      const boxes: PlateBoxRecord[] = workflow.boxes
        .filter((box) => box.width > 0 && box.height > 0)
        .map((box) => ({
          x: box.x,
          y: box.y,
          width: box.width,
          height: box.height,
          confidence: clamp01(Number(box.confidence || 0)),
          label: normalizeLabel(box.label),
        }));

      if (USE_LOCAL_PADDLE_OCR && boxes.length > 0) {
        const { plate, entries } = await recognizeBoxesWithPaddle(input, boxes, 'paddleocr');
        return { plate, entries, detectorOk: true, imageWidth: 0, imageHeight: 0 };
      }

      const plate: PlateResult = {
        status: 'No Plate Found',
        plateNumber: null,
        confidence: null,
        boxes,
        engine: USE_LOCAL_PADDLE_OCR ? 'paddleocr' : 'roboflow',
        detectionConfidence: boxes[0]?.confidence ?? null,
        ocrConfidence: null,
      };

      if (workflow.plateNumber || boxes.length > 0 || workflow.rawTextValues.length > 0) {
        plate.status = workflow.status;
        plate.plateNumber = workflow.plateNumber;
        plate.confidence = workflow.confidence;
        plate.text = workflow.plateNumber;
        plate.ocrConfidence = null;
        if (workflow.rawTextValues.length > 0) {
          plate.recognizedPlates = workflow.rawTextValues.map((text, index) => {
            const clean = text && !isUnreadableText(text) ? text : null;
            const box = boxes[index] || workflow.boxes[index];
            return {
              plateNumber: clean,
              confidence: box?.confidence ?? null,
              texts: text ? [text] : [],
              scores: [],
              box: mapRecognitionBox(box),
              success: Boolean(clean),
            };
          });
        }
      } else {
        plate.status = workflow.status;
        plate.error = workflow.error;
      }

      const entries: PlateEntry[] = boxes.map((box, index) => {
        const rawText = workflow.rawTextValues[index];
        const plateNumber = rawText && !isUnreadableText(rawText) ? rawText.trim() : null;
        return {
          box,
          plateNumber,
          ocrConfidence: null,
          detectionConfidence: box.confidence,
          status: plateNumber ? 'Text Recognized' : 'Plate Detected',
        };
      });

      if (workflow.plateNumber && entries.length > 0 && !entries.some((entry) => entry.plateNumber)) {
        entries[0].plateNumber = workflow.plateNumber;
        entries[0].status = 'Text Recognized';
      }
      if (workflow.plateNumber && entries.length === 0) {
        entries.push({
          box: null,
          plateNumber: workflow.plateNumber,
          ocrConfidence: null,
          detectionConfidence: null,
          status: 'Text Recognized',
        });
      }

      return {
        plate,
        entries,
        detectorOk: true,
        ...(plate.error ? { error: plate.error } : {}),
        imageWidth: 0,
        imageHeight: 0,
      };
    } catch (error: any) {
      return failurePlateExtraction(USE_LOCAL_PADDLE_OCR ? 'paddleocr' : 'roboflow', error?.message || 'Plate recognition failed');
    }
  })();
}

function boxCenter(box: { x: number; y: number; width: number; height: number }) {
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function distanceBetweenBoxCenters(a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) {
  const ac = boxCenter(a);
  const bc = boxCenter(b);
  return Math.hypot(ac.x - bc.x, ac.y - bc.y);
}

function buildObservations(args: {
  vehicleBoxes: DetectionBoxRecord[];
  plateEntries: PlateEntry[];
  plateExtraction: PlateExtraction;
  frameWidth: number;
  frameHeight: number;
  timestamp: string;
  imageBase64: string;
  mimeType: string;
  direction: CaptureDirection;
}): TrackerObservation[] {
  const { vehicleBoxes, plateEntries, plateExtraction, frameWidth, frameHeight, timestamp, imageBase64, mimeType, direction } = args;
  const observations: TrackerObservation[] = [];
  const resultVehicleByEntry = new Map<number, number>();
  const usedVehicles = new Set<number>();

  // Pair each plate observation with the nearest unused vehicle box (one plate per vehicle).
  if (vehicleBoxes.length > 0) {
    const pairs: Array<{ entryIndex: number; vehicleIndex: number; distance: number }> = [];
    for (let entryIndex = 0; entryIndex < plateEntries.length; entryIndex++) {
      const entry = plateEntries[entryIndex];
      for (let vehicleIndex = 0; vehicleIndex < vehicleBoxes.length; vehicleIndex++) {
        const vehicleBox = vehicleBoxes[vehicleIndex];
        if (!(vehicleBox.width > 0) || !(vehicleBox.height > 0)) continue;
        const distance = entry.box ? distanceBetweenBoxCenters(entry.box, vehicleBox) : 0;
        pairs.push({ entryIndex, vehicleIndex, distance });
      }
    }
    pairs.sort((a, b) => a.distance - b.distance);
    for (const pair of pairs) {
      if (resultVehicleByEntry.has(pair.entryIndex) || usedVehicles.has(pair.vehicleIndex)) continue;
      resultVehicleByEntry.set(pair.entryIndex, pair.vehicleIndex);
      usedVehicles.add(pair.vehicleIndex);
    }
  }

  const makeObservation = (vehicleBox: DetectionBoxRecord | null, entry: PlateEntry | null): TrackerObservation | null => {
    const plateBox = entry?.box ?? null;
    const plateNumber = entry?.plateNumber ?? null;
    const ocrStatus = entry?.status
      || (plateExtraction.detectorOk ? 'No Plate Found' : 'Recognition Failed');
    // Never create a track for a classification-only result with no spatial or plate identity.
    if (!vehicleBox && !plateBox && !plateNumber) return null;
    const vehicleType = vehicleBox?.classLabel || null;
    const base = {
      frameWidth,
      frameHeight,
      vehicleBox: vehicleBox && vehicleBox.width > 0 && vehicleBox.height > 0 ? vehicleBox : null,
      plateBox,
      plateNumber,
      plateConfidence: entry?.ocrConfidence ?? null,
      detectionConfidence: entry?.detectionConfidence ?? null,
      ocrStatus,
      vehicleType,
      vehicleConfidence: vehicleBox?.confidence ?? null,
      timestamp,
      imageBase64,
      mimeType,
      direction,
    };
    return { ...base, qualityScore: scoreObservation(base) };
  };

  // Observations that have both a plate and a vehicle box.
  for (let entryIndex = 0; entryIndex < plateEntries.length; entryIndex++) {
    const entry = plateEntries[entryIndex];
    const vehicleIndex = resultVehicleByEntry.get(entryIndex);
    const vehicleBox = vehicleIndex != null ? vehicleBoxes[vehicleIndex] : null;
    const observation = makeObservation(vehicleBox, entry);
    if (observation) observations.push(observation);
  }

  // Vehicle boxes that were not paired with any plate need a no-plate observation too.
  for (let vehicleIndex = 0; vehicleIndex < vehicleBoxes.length; vehicleIndex++) {
    if (usedVehicles.has(vehicleIndex)) continue;
    const observation = makeObservation(vehicleBoxes[vehicleIndex], null);
    if (observation) observations.push(observation);
  }

  return observations;
}

function plateForObservation(observation: TrackerObservation, plateExtraction: PlateExtraction): PlateResult {
  const boxes = observation.plateBox ? [observation.plateBox] : [];
  const recognizedPlates: PlateRecognitionRecord[] | undefined = observation.plateBox || observation.plateNumber
    ? [{
      plateNumber: observation.plateNumber,
      confidence: observation.plateConfidence,
      texts: observation.plateNumber ? [observation.plateNumber] : [],
      scores: observation.plateConfidence != null ? [observation.plateConfidence] : [],
      box: observation.plateBox,
      success: Boolean(observation.plateNumber),
      ...(observation.ocrStatus === 'Recognition Failed' && plateExtraction.plate.error ? { error: plateExtraction.plate.error } : {}),
    }]
    : undefined;
  return {
    status: observation.ocrStatus as PlateResult['status'],
    plateNumber: observation.plateNumber,
    confidence: observation.plateConfidence,
    boxes,
    engine: plateExtraction.plate.engine,
    recognizedPlates,
    text: observation.plateNumber,
    detectionConfidence: observation.detectionConfidence,
    ocrConfidence: observation.plateConfidence,
    croppedImage: null,
    ...(observation.ocrStatus === 'Recognition Failed' && plateExtraction.plate.error ? { error: plateExtraction.plate.error } : {}),
  };
}

function formatReason(observation: TrackerObservation, plateExtraction: PlateExtraction, vehicleError?: string): string {
  const parts: string[] = [];
  if (observation.vehicleType) {
    const confidence = observation.vehicleConfidence != null ? ` (${Math.round(observation.vehicleConfidence * 100)}%)` : '';
    parts.push(`${observation.vehicleType} detected${confidence}.`);
  }
  if (observation.plateNumber) {
    const confidence = observation.plateConfidence != null ? ` (${Math.round(observation.plateConfidence * 100)}% OCR)` : '';
    parts.push(`Plate ${observation.plateNumber} recognized${confidence}.`);
  } else if (observation.plateBox) {
    parts.push(observation.ocrStatus === 'Recognition Failed' ? 'Plate detected but OCR failed.' : 'Plate detected; no readable text.');
  } else if (observation.ocrStatus === 'Recognition Failed') {
    parts.push(plateExtraction.error ? `Plate recognition failed: ${plateExtraction.error}` : 'Plate recognition failed.');
  } else {
    parts.push('No readable license plate detected.');
  }
  if (vehicleError && !observation.vehicleType) {
    parts.push(`Vehicle detector unavailable: ${vehicleError}`.slice(0, 300));
  }
  return parts.join(' ');
}

function ephemeralEvent(args: {
  id?: string;
  trackId?: string | null;
  observation: TrackerObservation | null;
  plateExtraction: PlateExtraction;
  timestamp: string;
  cameraId: string;
  cameraName: string;
  gateId: string | null;
  direction: CaptureDirection;
  provider: string;
  modelId: string;
  modelVersion: string;
  source: string;
  vehicleError?: string;
}): DetectionEventRecord {
  const { observation, plateExtraction } = args;
  const plate = observation ? plateForObservation(observation, plateExtraction) : plateExtraction.plate;
  const boxes = observation?.vehicleBox ? [observation.vehicleBox] : [];
  const detectedPlateBox = observation?.plateBox || plate.boxes[0] || null;
  return {
    id: args.id || (observation ? `LIVE-${Date.now()}-${randomUUID().slice(0, 8)}` : `LIVE-${Date.now()}-${randomUUID().slice(0, 8)}`),
    timestamp: observation?.timestamp || args.timestamp,
    cameraId: args.cameraId,
    cameraName: args.cameraName,
    gateId: args.gateId,
    direction: args.direction,
    provider: args.provider,
    modelId: args.modelId,
    modelVersion: args.modelVersion,
    decision: observation ? 'DETECTED' : 'NO_VEHICLE',
    reason: observation
      ? formatReason(observation, plateExtraction, args.vehicleError)
      : args.vehicleError
        ? `No vehicle detected. Vehicle detector unavailable: ${args.vehicleError}`.slice(0, 500)
        : 'No vehicle detected above confidence threshold.',
    confidence: observation?.vehicleConfidence ?? null,
    primaryClass: observation?.vehicleType ?? null,
    vehicleType: observation?.vehicleType ?? null,
    vehicleColor: null,
    plateNumber: observation?.plateNumber ?? plate.plateNumber ?? null,
    plateDetectionConfidence: observation?.detectionConfidence ?? plate.detectionConfidence ?? detectedPlateBox?.confidence ?? null,
    ocrConfidence: observation?.plateConfidence ?? plate.ocrConfidence ?? null,
    ocrStatus: observation?.ocrStatus ?? plate.status ?? 'No Plate Found',
    snapshotPath: null,
    vehicleImagePath: null,
    plateImagePath: null,
    frameWidth: observation?.frameWidth || plateExtraction.imageWidth || null,
    frameHeight: observation?.frameHeight || plateExtraction.imageHeight || null,
    vehicleImageUrl: null,
    frameImageUrl: null,
    plateImageUrl: null,
    source: args.source,
    trackId: args.trackId ?? null,
    captureStatus: null,
    boxes,
    plate: { ...plate, croppedImage: plateExtraction.plate.croppedImage ?? null },
  };
}

function summaryFromRecord(record: DetectionEventRecord, isNew: boolean, updated: boolean, persisted: boolean): CaptureSummary {
  return {
    id: record.id,
    trackId: record.trackId,
    isNew,
    updated,
    persisted,
    timestamp: record.timestamp,
    cameraId: record.cameraId,
    cameraName: record.cameraName,
    direction: record.direction,
    plateNumber: record.plateNumber,
    ocrStatus: record.ocrStatus,
    ocrConfidence: record.ocrConfidence,
    plateDetectionConfidence: record.plateDetectionConfidence,
    vehicleType: record.vehicleType,
    vehicleColor: record.vehicleColor,
    vehicleImageUrl: record.vehicleImageUrl,
    frameImageUrl: record.frameImageUrl,
    plateImageUrl: record.plateImageUrl,
    captureStatus: record.captureStatus,
  };
}

function cacheSummary(trackId: string, summary: CaptureSummary) {
  if (captureSummaryByTrack.size >= MAX_SUMMARY_CACHE) {
    const firstKey = captureSummaryByTrack.keys().next().value;
    if (firstKey) captureSummaryByTrack.delete(firstKey);
  }
  captureSummaryByTrack.set(trackId, summary);
}


export function hasValidRecognizedPlate(obs: Pick<TrackerObservation, 'plateNumber' | 'ocrStatus'> | null | undefined): boolean {
  const plate = normalizePlate(obs?.plateNumber);
  if (!plate) return false;
  // Require OCR to have actually recognized text; reject missing/failed/ambiguous results.
  return obs?.ocrStatus === 'Text Recognized';
}
async function persistObservation(args: {
  track: PassageTrack;
  observation: TrackerObservation;
  existingRecord: DetectionEventRecord | null;
  plateExtraction: PlateExtraction;
  cameraId: string;
  cameraName: string;
  gateId: string | null;
  direction: CaptureDirection;
  provider: string;
  modelId: string;
  modelVersion: string;
  source: string;
  frameWidth: number;
  frameHeight: number;
  vehicleError?: string;
}): Promise<{ record: DetectionEventRecord; summary: CaptureSummary; isNew: boolean; updated: boolean; persistenceError?: string } | null> {
  const {
    track, observation, existingRecord, plateExtraction, cameraId, cameraName, gateId, direction,
    provider, modelId, modelVersion, source, frameWidth, frameHeight, vehicleError,
  } = args;
  // Backend validation: only capture/save when a plate was detected and OCR produced a valid recognized number.
  if (!hasValidRecognizedPlate(observation)) return null;

  const isUpdate = Boolean(track.captureId && track.hasRecord);
  const eventId = track.captureId || `DET-${Date.now()}-${randomUUID().slice(0, 8)}`;
  const previous = isUpdate ? existingRecord || await getCaptureEvent(eventId) : existingRecord;
  const timestamp = isUpdate && previous ? previous.timestamp : observation.timestamp;
  const fallbackPlateBase64 = plateExtraction.plate.croppedImage
    ? plateExtraction.plate.croppedImage.replace(/^data:[^;]+;base64,/, '')
    : null;

  let saved: SavedCaptureImages;
  try {
    saved = await saveCaptureImages({
      captureId: eventId,
      cameraId,
      timestamp,
      imageBase64: observation.imageBase64 || '',
      mimeType: observation.mimeType || 'image/jpeg',
      vehicleBox: observation.vehicleBox,
      plateBox: observation.plateBox,
      plateFallbackBase64: fallbackPlateBase64,
    });
  } catch (error: any) {
    saved = {
      snapshotPath: previous?.snapshotPath ?? null,
      vehicleImagePath: previous?.vehicleImagePath ?? previous?.snapshotPath ?? null,
      plateImagePath: previous?.plateImagePath ?? null,
      vehicleColor: previous?.vehicleColor ?? null,
      errors: [error?.message || 'Failed to save images'],
    };
  }

  const snapshotPath = saved.snapshotPath || previous?.snapshotPath || null;
  const vehicleImagePath = saved.vehicleImagePath || previous?.vehicleImagePath || previous?.snapshotPath || snapshotPath;
  const plateImagePath = saved.plateImagePath || previous?.plateImagePath || null;
  const vehicleColor = saved.vehicleColor || previous?.vehicleColor || null;

  // Only persist validated detections with both required images.
  if (!vehicleImagePath || !plateImagePath) {
    throw new Error(saved.errors[0] || 'Vehicle/plate images were not captured; detection was not saved.');
  }
  const captureStatus = saved.errors.length > 0 ? 'partial' : 'captured';
  const plateForRecord = plateForObservation(observation, plateExtraction);
  const writeInput: CaptureWriteInput = {
    id: eventId,
    timestamp,
    cameraId,
    cameraName,
    gateId,
    direction,
    provider,
    modelId,
    modelVersion,
    decision: 'DETECTED',
    reason: formatReason(observation, plateExtraction, vehicleError),
    confidence: observation.vehicleConfidence ?? null,
    primaryClass: observation.vehicleType ?? null,
    vehicleType: observation.vehicleType ?? null,
    vehicleColor,
    plateNumber: observation.plateNumber ?? plateForRecord.plateNumber ?? null,
    plateDetectionConfidence: observation.detectionConfidence ?? plateForRecord.detectionConfidence ?? null,
    ocrConfidence: observation.plateConfidence ?? plateForRecord.ocrConfidence ?? null,
    ocrStatus: observation.ocrStatus || plateForRecord.status || 'No Plate Found',
    snapshotPath,
    vehicleImagePath,
    plateImagePath,
    source,
    trackId: track.trackId,
    captureStatus,
    imageWidth: frameWidth || observation.frameWidth || null,
    imageHeight: frameHeight || observation.frameHeight || null,
    boxes: observation.vehicleBox ? [observation.vehicleBox] : [],
    plate: { ...plateForRecord, croppedImage: null },
  };

  const writeResult = isUpdate
    ? { created: false, record: await updateCapture(eventId, writeInput) }
    : await insertOrUpdateCapture(writeInput);
  track.captureId = writeResult.record.id;
  track.hasRecord = true;
  const isNew = !isUpdate && writeResult.created;
  const updated = isUpdate || (!writeResult.created && !isNew);
  const summary = summaryFromRecord(writeResult.record, isNew, updated, true);
  if (track.trackId) cacheSummary(track.trackId, summary);
  return { record: writeResult.record, summary, isNew, updated };
}

export async function detectFromImage(input: {
  cameraId: string;
  cameraName?: string;
  gateId?: string;
  direction?: CaptureDirection;
  imageBase64: string;
  mimeType?: string;
  source?: 'manual' | 'camera' | 'upload';
  confidenceThreshold?: number;
  imageWidth?: number;
  imageHeight?: number;
}): Promise<AnalyzeDetectionResult> {
  const settings = await getSettings();
  const threshold = typeof input.confidenceThreshold === 'number'
    ? Math.max(0, Math.min(1, input.confidenceThreshold))
    : settings.confidenceThreshold;

  const camera = await getCamera(input.cameraId);
  const cameraName = input.cameraName || camera?.name || input.cameraId;
  const gateId = input.gateId ?? camera?.gate_id ?? null;
  const direction = input.direction || inferCameraDirection({ id: input.cameraId, name: cameraName }, gateId);
  const source = input.source || 'manual';
  const mimeType = input.mimeType || 'image/jpeg';
  const rawBase64 = String(input.imageBase64 || '').replace(/^data:[^;]+;base64,/, '');
  const imageBuffer = Buffer.from(rawBase64, 'base64');
  if (imageBuffer.length === 0) throw new Error('imageBase64 is required');

  const dimensions = readImageDimensions(imageBuffer);
  let frameWidth = dimensions?.width || (Number(input.imageWidth) > 0 ? Math.floor(Number(input.imageWidth)) : 0);
  let frameHeight = dimensions?.height || (Number(input.imageHeight) > 0 ? Math.floor(Number(input.imageHeight)) : 0);

  const provider = getInferenceProvider();
  const plateDetectorProvider = env.plateDetectorProvider === 'yolo11' ? 'yolo11' : 'roboflow_workflow';
  const timestamp = new Date().toISOString();

  // Some providers throw synchronously when unconfigured; normalize that into a rejected promise
  // so local plate detection can still run without a vehicle classifier.
  let vehiclePromise: Promise<Awaited<ReturnType<typeof provider.detectImage>>>;
  try {
    vehiclePromise = Promise.resolve(provider.detectImage({ imageBase64: rawBase64, mimeType }));
  } catch (error) {
    vehiclePromise = Promise.reject(error);
  }
  const platePromise = plateDetectorProvider === 'yolo11'
    ? extractYoloPlate({ imageBase64: rawBase64, mimeType, confidenceThreshold: threshold })
    : extractWorkflowPlate({ imageBase64: rawBase64, mimeType });

  const [vehicleSettled, plateExtraction] = await Promise.all([
    vehiclePromise.then(
      (value) => ({ ok: true as const, value }),
      (error) => ({ ok: false as const, error: error instanceof Error ? error : new Error(String(error || 'Vehicle detection failed')) }),
    ),
    platePromise,
  ]);

  if (!vehicleSettled.ok && !plateExtraction.detectorOk && plateExtraction.entries.length === 0 && plateExtraction.plate.boxes.length === 0) {
    throw vehicleSettled.error;
  }

  const vehicleError = vehicleSettled.ok ? undefined : (vehicleSettled.error?.message || 'Vehicle detection failed');
  const vehicleResult = vehicleSettled.ok ? vehicleSettled.value : null;
  const filtered: DetectionBoxRecord[] = vehicleResult
    ? vehicleResult.boxes
      .map((box: DetectionBox) => ({
        classLabel: String(box.classLabel || 'Unknown').trim() || 'Unknown',
        confidence: clamp01(Number(box.confidence || 0)),
        x: Number(box.x || 0),
        y: Number(box.y || 0),
        width: Math.max(0, Number(box.width || 0)),
        height: Math.max(0, Number(box.height || 0)),
      }))
      .filter((box) => box.confidence >= threshold)
    : [];

  const plateExtractionWithDims: PlateExtraction = {
    ...plateExtraction,
    imageWidth: plateExtraction.imageWidth || 0,
    imageHeight: plateExtraction.imageHeight || 0,
  };
  if ((!frameWidth || !frameHeight) && plateExtraction.imageWidth > 0 && plateExtraction.imageHeight > 0) {
    frameWidth = plateExtraction.imageWidth;
    frameHeight = plateExtraction.imageHeight;
  }

  const primaryVehicle = primaryFromBoxes(filtered);
  const plate = plateExtractionWithDims.plate;
  const primaryPlateBox = plate.boxes[0] || null;
  const primaryPlateConfidence = plate.detectionConfidence ?? primaryPlateBox?.confidence ?? null;
  const primaryOcrConfidence = plate.ocrConfidence ?? null;
  const hasPlateObservation = plate.boxes.length > 0 || Boolean(plate.plateNumber);
  const decision = primaryVehicle || hasPlateObservation ? 'DETECTED' : 'NO_VEHICLE';
  const reason = decision === 'DETECTED'
    ? (primaryVehicle
      ? `${primaryVehicle.classLabel} detected (${Math.round(primaryVehicle.confidence * 100)}%).`
      : 'Plate detected without vehicle classification.')
    : vehicleError
      ? `No vehicle detected. Vehicle detector unavailable: ${vehicleError}`.slice(0, 500)
      : 'No vehicle detected above confidence threshold.';

  const observations = buildObservations({
    vehicleBoxes: filtered,
    plateEntries: plateExtractionWithDims.entries,
    plateExtraction: plateExtractionWithDims,
    frameWidth,
    frameHeight,
    timestamp,
    imageBase64: rawBase64,
    mimeType,
    direction,
  });

  const nowMs = Date.now();
  // Upload tests persist their own capture without touching the live camera tracker for that camera.
  // Each upload gets a short-lived tracker scope, so repeated uploads are independent passages too.
  const trackingScope = source === 'upload' ? `__upload__:${input.cameraId}:${randomUUID()}` : input.cameraId;
  const observeResult = tracker.observe(trackingScope, observations, nowMs);
  if (source === 'upload') tracker.resetCamera(trackingScope);
  for (const expiredTrackId of observeResult.expiredTrackIds) {
    captureSummaryByTrack.delete(expiredTrackId);
  }

  const recordsForResponse: DetectionEventRecord[] = [];
  const captures: CaptureSummary[] = [];
  let persistenceError: string | undefined;
  let primaryEvent: DetectionEventRecord | null = null;
  let primaryCapture: CaptureSummary | null = null;
  let primaryTrackId: string | null = null;
  let newCaptureCount = 0;
  const actionFlags = new Set<TrackAction>();

  for (const decisionItem of observeResult.decisions) {
    actionFlags.add(decisionItem.action);
    const { track, observation } = decisionItem;
    if (decisionItem.action === 'cooldown' || !track) {
      const event = ephemeralEvent({
        id: track?.captureId || undefined,
        trackId: track?.trackId ?? null,
        observation,
        plateExtraction: plateExtractionWithDims,
        timestamp,
        cameraId: input.cameraId,
        cameraName,
        gateId,
        direction,
        provider: vehicleResult?.provider || env.aiProvider,
        modelId: vehicleResult?.modelId || env.roboflowModelId,
        modelVersion: vehicleResult?.modelVersion || env.roboflowModelVersion,
        source,
        vehicleError,
      });
      if (!primaryEvent) primaryEvent = event;
      if (!primaryTrackId) primaryTrackId = track?.trackId ?? null;
      continue;
    }

    // The tracker may have created a track whose first persistence attempt failed.
    const needsCreate = !track.hasRecord || !track.captureId;
    const observationToPersist = track.best || observation;
    const canPersistValidPlate = hasValidRecognizedPlate(observationToPersist);
    const shouldPersist = canPersistValidPlate && (needsCreate || decisionItem.action === 'updated');
    if (shouldPersist) {
      try {
        const persisted = await persistObservation({
          track,
          observation: observationToPersist,
          existingRecord: !needsCreate && track.captureId ? await getCaptureEvent(track.captureId) : null,
          plateExtraction: plateExtractionWithDims,
          cameraId: input.cameraId,
          cameraName,
          gateId,
          direction,
          provider: vehicleResult?.provider || env.aiProvider,
          modelId: vehicleResult?.modelId || env.roboflowModelId,
          modelVersion: vehicleResult?.modelVersion || env.roboflowModelVersion,
          source,
          frameWidth,
          frameHeight,
          vehicleError,
        });
        if (persisted) {
          captures.push(persisted.summary);
          recordsForResponse.push(persisted.record);
          if (persisted.isNew) newCaptureCount += 1;
          if (!primaryEvent) primaryEvent = persisted.record;
          if (!primaryCapture) primaryCapture = persisted.summary;
          if (!primaryTrackId) primaryTrackId = track.trackId;
          continue;
        }
        // Fell through (invalid plate) - do not persist.
      } catch (error: any) {
        persistenceError = error?.message || 'Unable to persist capture record';
        console.warn('[detections] persistence failed', persistenceError);
        const event = ephemeralEvent({
          id: track.captureId || undefined,
          trackId: track.trackId,
          observation,
          plateExtraction: plateExtractionWithDims,
          timestamp,
          cameraId: input.cameraId,
          cameraName,
          gateId,
          direction,
          provider: vehicleResult?.provider || env.aiProvider,
          modelId: vehicleResult?.modelId || env.roboflowModelId,
          modelVersion: vehicleResult?.modelVersion || env.roboflowModelVersion,
          source,
          vehicleError,
        });
        if (!primaryEvent) primaryEvent = event;
        if (!primaryTrackId) primaryTrackId = track.trackId;
        continue;
      }
    }

    // No valid recognized plate (or not persistable): never save/upload to Supabase.
    // If a previous record exists (rare/legacy), keep returning it without new writes.
    if (!track.captureId || !track.hasRecord) {
      const event = ephemeralEvent({
        id: undefined,
        trackId: track.trackId,
        observation,
        plateExtraction: plateExtractionWithDims,
        timestamp,
        cameraId: input.cameraId,
        cameraName,
        gateId,
        direction,
        provider: vehicleResult?.provider || env.aiProvider,
        modelId: vehicleResult?.modelId || env.roboflowModelId,
        modelVersion: vehicleResult?.modelVersion || env.roboflowModelVersion,
        source,
        vehicleError,
      });
      if (!primaryEvent) primaryEvent = event;
      if (!primaryTrackId) primaryTrackId = track.trackId;
      continue;
    }

    // Duplicate frame for an already-persisted passage: no DB write, no notification.
    // Keep the saved capture metadata/image URLs, but use the current frame's geometry so the live
    // overlay remains aligned as the vehicle moves.
    const existingRecord = track.captureId ? await getCaptureEvent(track.captureId) : null;
    const basePlate: PlateResult = existingRecord?.plate || {
      status: 'No Plate Found',
      plateNumber: existingRecord?.plateNumber ?? null,
      confidence: null,
      boxes: [],
    };
    const livePlate: PlateResult | undefined = existingRecord
      ? {
        ...basePlate,
        boxes: observation.plateBox ? [observation.plateBox] : [],
        detectionConfidence: observation.detectionConfidence ?? basePlate.detectionConfidence ?? null,
      }
      : undefined;
    const event: DetectionEventRecord = existingRecord
      ? {
        ...existingRecord,
        boxes: observation.vehicleBox ? [observation.vehicleBox] : [],
        frameWidth: observation.frameWidth || existingRecord.frameWidth || frameWidth || null,
        frameHeight: observation.frameHeight || existingRecord.frameHeight || frameHeight || null,
        ...(livePlate ? { plate: livePlate } : {}),
      }
      : ephemeralEvent({
        id: track.captureId || undefined,
        trackId: track.trackId,
        observation,
        plateExtraction: plateExtractionWithDims,
        timestamp,
        cameraId: input.cameraId,
        cameraName,
        gateId,
        direction,
        provider: vehicleResult?.provider || env.aiProvider,
        modelId: vehicleResult?.modelId || env.roboflowModelId,
        modelVersion: vehicleResult?.modelVersion || env.roboflowModelVersion,
        source,
        vehicleError,
      });
    const cachedSummary = captureSummaryByTrack.get(track.trackId) || (existingRecord ? summaryFromRecord(existingRecord, false, false, true) : null);
    // Duplicate frames never re-notify: isNew is true only for the first persisted observation.
    const existingSummary = cachedSummary ? { ...cachedSummary, isNew: false, updated: false } : null;
    if (existingSummary) captures.push(existingSummary);
    if (!primaryEvent) primaryEvent = event;
    if (!primaryCapture && existingSummary) primaryCapture = existingSummary;
    if (!primaryTrackId) primaryTrackId = track.trackId;
  }

  // If a track was already active and this frame had no vehicle/plate observation, decisions may be empty.
  if (!primaryEvent) {
    primaryEvent = ephemeralEvent({
      observation: null,
      plateExtraction: plateExtractionWithDims,
      timestamp,
      cameraId: input.cameraId,
      cameraName,
      gateId,
      direction,
      provider: vehicleResult?.provider || env.aiProvider,
      modelId: vehicleResult?.modelId || env.roboflowModelId,
      modelVersion: vehicleResult?.modelVersion || env.roboflowModelVersion,
      source,
      vehicleError,
    });
  }

  const normalizedPlateStatus =
    plate.status === 'Text Recognized' ? 'recognized'
      : plate.status === 'Plate Detected' ? 'detected'
        : plate.status === 'No Plate Found' ? 'no_plate_detected'
          : plate.status === 'Recognition Failed' ? 'recognition_failed'
            : String(plate.status || '').toLowerCase();

  let trackingAction: TrackAction = 'none';
  if (observations.length > 0) {
    if (actionFlags.has('created')) trackingAction = 'created';
    else if (actionFlags.has('updated')) trackingAction = 'updated';
    else if (actionFlags.has('duplicate')) trackingAction = 'duplicate';
    else if (actionFlags.has('cooldown')) trackingAction = 'cooldown';
  }
  const tracking: TrackingSummary = {
    cameraId: input.cameraId,
    trackId: primaryTrackId,
    action: trackingAction,
    activeTracks: observeResult.activeTracks,
    newCaptures: newCaptureCount,
  };

  const combinedModel = plateDetectorProvider === 'yolo11' ? 'YOLO11 + PaddleOCR' : (vehicleResult?.modelId || env.roboflowModelId);
  return {
    success: true,
    model: combinedModel,
    modelVersion: vehicleResult?.modelVersion || env.roboflowModelVersion,
    provider: vehicleResult?.provider || env.aiProvider,
    timestamp,
    cameraId: input.cameraId,
    cameraName,
    direction,
    frameWidth,
    frameHeight,
    detections: filtered.map((b) => ({
      class: b.classLabel,
      confidence: b.confidence,
      boundingBox: { x: b.x, y: b.y, width: b.width, height: b.height },
    })),
    totalDetections: filtered.length,
    plate: { ...plate, croppedImage: plate.croppedImage ?? null },
    plateText: plate.plateNumber,
    detection: {
      confidence: primaryPlateConfidence,
      boundingBox: primaryPlateBox ? {
        x1: primaryPlateBox.x,
        y1: primaryPlateBox.y,
        x2: primaryPlateBox.x + primaryPlateBox.width,
        y2: primaryPlateBox.y + primaryPlateBox.height,
      } : null,
    },
    ocr: {
      text: plate.plateNumber,
      confidence: primaryOcrConfidence,
    },
    status: normalizedPlateStatus,
    event: primaryEvent,
    capture: primaryCapture || captures[0] || null,
    captures,
    tracking,
    ...(persistenceError ? { persistenceError } : {}),
  };
}
