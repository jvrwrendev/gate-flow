import { getSetting } from '../../db/database.ts';
import { env } from '../../config/env.ts';
import { getInferenceProvider } from '../inference/index.ts';
import type { DetectionBox } from '../inference/types.ts';
import { recognizePlateFromImage } from '../inference/RoboflowWorkflowOcrService.ts';
import { recognizePlatesWithPaddleOcr } from '../ocr/PaddleOcrService.ts';
import { detectLicensePlatesWithYolo11 } from '../inference/Yolo11PlateDetectionService.ts';

type DetectionSettings = {
  confidenceThreshold: number;
  duplicateWindowSeconds: number;
  frameSampleMs: number;
  autoOpenOnAuthorized: boolean;
};

export type DetectionBoxRecord = {
  classLabel: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type DetectionEventRecord = {
  id: string;
  timestamp: string;
  cameraId: string;
  gateId: string | null;
  provider: string;
  modelId: string;
  modelVersion: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primaryClass: string | null;
  snapshotPath: string | null;
  boxes: DetectionBoxRecord[];
};

export type PlateResult = {
  status: 'Processing' | 'Text Recognized' | 'Plate Detected' | 'No Plate Found' | 'Recognition Failed' | 'Plate Recognized' | 'No Plate Detected';
  plateNumber: string | null;
  confidence: number | null;
  boxes: Array<{ x: number; y: number; width: number; height: number; confidence: number; label: string }>;
  engine?: string;
  recognizedPlates?: Array<{
    plateNumber: string | null;
    confidence: number | null;
    texts: string[];
    scores: number[];
    box: { x: number; y: number; width: number; height: number; confidence: number; label: string } | null;
    error?: string;
  }>;
  error?: string;
  // Compatibility/extended fields
  text?: string | null;
  detectionConfidence?: number | null;
  ocrConfidence?: number | null;
  croppedImage?: string | null;
};

export type AnalyzeDetectionResult = {
  success: true;
  model: string;
  modelVersion: string;
  provider: string;
  timestamp: string;
  cameraId: string;
  detections: Array<{
    class: string;
    confidence: number;
    boundingBox: { x: number; y: number; width: number; height: number };
  }>;
  totalDetections: number;
  plate: PlateResult;
  // Extended compatibility fields for clients expecting simplified OCR payloads.
  plateText?: string | null;
  detection?: {
    confidence: number | null;
    boundingBox: { x1: number; y1: number; x2: number; y2: number } | null;
  };
  ocr?: {
    text: string | null;
    confidence: number | null;
  };
  status?: string;
  // Compatibility for existing UI consumers during testing mode.
  event: DetectionEventRecord & { plate?: PlateResult };
};

// OCR provider switch:
// true  = local PaddleOCR (crops plate boxes and reads text locally via Python)
// false = Roboflow workflow OCR (uses plate_numbers returned by the Roboflow workflow)
const USE_LOCAL_PADDLE_OCR: boolean = false;

const MAX_SESSION_EVENTS = 200;
const sessionEvents: DetectionEventRecord[] = [];
let sessionDetectionCount = 0;

function getSettings(): DetectionSettings {
  return getSetting<DetectionSettings>('detection', {
    confidenceThreshold: env.confidenceThreshold,
    duplicateWindowSeconds: env.duplicateWindowSeconds,
    frameSampleMs: env.cameraFrameSampleMs,
    autoOpenOnAuthorized: false,
  });
}

function clamp01(n: number) { return Math.max(0, Math.min(1, n)); }

function primaryFromBoxes(boxes: DetectionBox[]) {
  if (boxes.length === 0) return null;
  return [...boxes].sort((a, b) => b.confidence - a.confidence)[0];
}

export function getSessionDetectionCount() {
  return sessionDetectionCount;
}

export function clearSessionDetections() {
  sessionEvents.length = 0;
  sessionDetectionCount = 0;
}

export async function detectFromImage(input: {
  cameraId: string;
  gateId?: string;
  imageBase64: string;
  mimeType?: string;
  source?: 'manual' | 'camera' | 'upload';
  confidenceThreshold?: number;
}): Promise<AnalyzeDetectionResult> {
  const settings = getSettings();
  const threshold = typeof input.confidenceThreshold === 'number'
    ? Math.max(0, Math.min(1, input.confidenceThreshold))
    : settings.confidenceThreshold;

  const provider = getInferenceProvider();
  // Run vehicle detection and plate workflow in parallel to reduce total latency.
  const [vehicleSettled, workflowSettled] = await Promise.allSettled([
    provider.detectImage({ imageBase64: input.imageBase64, mimeType: input.mimeType }),
    recognizePlateFromImage({ imageBase64: input.imageBase64, mimeType: input.mimeType }),
  ]);

  if (vehicleSettled.status === 'rejected') {
    throw vehicleSettled.reason instanceof Error ? vehicleSettled.reason : new Error(String(vehicleSettled.reason || 'Vehicle detection failed'));
  }
  const result = vehicleSettled.value;

  const filtered = result.boxes
    .map((b) => ({
      classLabel: String(b.classLabel || 'Unknown').trim() || 'Unknown',
      confidence: clamp01(Number(b.confidence || 0)),
      x: Number(b.x || 0),
      y: Number(b.y || 0),
      width: Math.max(0, Number(b.width || 0)),
      height: Math.max(0, Number(b.height || 0)),
    }))
    .filter((b) => b.confidence >= threshold);

  const primary = primaryFromBoxes(filtered);
  const timestamp = new Date().toISOString();
  const id = `DET-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const decision = primary ? 'DETECTED' : 'NO_VEHICLE';
  const reason = primary
    ? `${primary.classLabel} detected (${Math.round(primary.confidence * 100)}%).`
    : 'No vehicle detected above confidence threshold.';

  // Best-effort plate recognition.
  // - roboflow_workflow: existing Roboflow workflow plate detection + OCR (or local PaddleOCR switch).
  // - yolo11: local YOLO11 plate detection + local PaddleOCR (requested integration).
  // Never fail vehicle detection because plate detection or OCR failed.
  let plate: PlateResult;
  const plateDetectorProvider = env.plateDetectorProvider === 'yolo11' ? 'yolo11' : 'roboflow_workflow';
  try {
    if (plateDetectorProvider === 'yolo11') {
      const yolo = await detectLicensePlatesWithYolo11({
        imageBase64: input.imageBase64,
        mimeType: input.mimeType,
        confidenceThreshold: threshold,
      });
      if (!yolo.success) {
        throw new Error(yolo.error || 'YOLO11 plate detection failed');
      }
      const yoloBoxes = yolo.detections.map((d) => ({
        x: d.x,
        y: d.y,
        width: d.width,
        height: d.height,
        confidence: d.confidence,
        label: d.label || 'License_Plate',
      }));
      plate = {
        status: yoloBoxes.length > 0 ? 'Plate Detected' : 'No Plate Found',
        plateNumber: null,
        confidence: null,
        boxes: yoloBoxes,
        engine: 'yolo11+paddleocr',
        detectionConfidence: yoloBoxes[0]?.confidence ?? null,
      };

      if (yoloBoxes.length > 0) {
        const paddle = await recognizePlatesWithPaddleOcr({
          imageBase64: input.imageBase64,
          mimeType: input.mimeType,
          boxes: yoloBoxes,
        });
        plate.recognizedPlates = paddle.recognitions.map(recognition => ({
          plateNumber: recognition.plateNumber,
          confidence: recognition.confidence,
          texts: recognition.texts,
          scores: recognition.scores,
          box: recognition.box ? {
            x: recognition.box.x,
            y: recognition.box.y,
            width: recognition.box.width,
            height: recognition.box.height,
            confidence: recognition.box.confidence ?? 0,
            label: recognition.box.label || 'License_Plate',
          } : null,
          ...(recognition.error ? { error: recognition.error } : {}),
        }));

        const firstCrop = paddle.recognitions.find(r => r.cropBase64)?.cropBase64 || null;
        plate.croppedImage = firstCrop ? `data:${paddle.recognitions.find(r => r.cropBase64)?.cropMimeType || 'image/jpeg'};base64,${firstCrop}` : null;

        if (paddle.best?.plateNumber) {
          plate.status = 'Text Recognized';
          plate.plateNumber = paddle.best.plateNumber;
          plate.confidence = paddle.best.confidence;
          plate.ocrConfidence = paddle.best.confidence;
          plate.text = paddle.best.plateNumber;
        } else if (paddle.recognitions.every(recognition => !recognition.success)) {
          plate.status = 'Recognition Failed';
          plate.error = Array.from(new Set(paddle.errors)).join('; ').slice(0, 500) || 'PaddleOCR failed for all detected plates';
        } else {
          plate.status = 'Plate Detected';
          plate.ocrConfidence = null;
          plate.text = null;
        }
      }
    } else {
      if (workflowSettled.status === 'rejected') {
        throw workflowSettled.reason instanceof Error ? workflowSettled.reason : new Error(String(workflowSettled.reason || 'Plate recognition failed'));
      }
      const workflow = workflowSettled.value;
      plate = {
        status: 'No Plate Found',
        plateNumber: null,
        confidence: null,
        boxes: workflow.boxes,
        engine: USE_LOCAL_PADDLE_OCR ? 'paddleocr' : 'roboflow',
        detectionConfidence: workflow.boxes[0]?.confidence ?? null,
      };

      if (workflow.boxes.length > 0) {
        if (USE_LOCAL_PADDLE_OCR) {
          // Local PaddleOCR path (kept for switching back on).
          const paddle = await recognizePlatesWithPaddleOcr({
            imageBase64: input.imageBase64,
            mimeType: input.mimeType,
            boxes: workflow.boxes,
          });
          plate.recognizedPlates = paddle.recognitions.map(recognition => ({
            plateNumber: recognition.plateNumber,
            confidence: recognition.confidence,
            texts: recognition.texts,
            scores: recognition.scores,
            box: recognition.box ? {
              x: recognition.box.x,
              y: recognition.box.y,
              width: recognition.box.width,
              height: recognition.box.height,
              confidence: recognition.box.confidence ?? 0,
              label: recognition.box.label || 'License_Plate',
            } : null,
            ...(recognition.error ? { error: recognition.error } : {}),
          }));

          const firstCrop = paddle.recognitions.find(r => r.cropBase64)?.cropBase64 || null;
          plate.croppedImage = firstCrop ? `data:${paddle.recognitions.find(r => r.cropBase64)?.cropMimeType || 'image/jpeg'};base64,${firstCrop}` : null;

          if (paddle.best?.plateNumber) {
            plate.status = 'Text Recognized';
            plate.plateNumber = paddle.best.plateNumber;
            plate.confidence = paddle.best.confidence;
            plate.ocrConfidence = paddle.best.confidence;
            plate.text = paddle.best.plateNumber;
          } else if (paddle.recognitions.every(recognition => !recognition.success)) {
            plate.status = 'Recognition Failed';
            plate.error = Array.from(new Set(paddle.errors)).join('; ').slice(0, 500) || 'PaddleOCR failed for all detected plates';
          } else {
            plate.status = 'Plate Detected';
          }
        } else {
          // Roboflow workflow OCR path (no local PaddleOCR process).
          plate.status = workflow.status;
          plate.plateNumber = workflow.plateNumber;
          plate.confidence = workflow.confidence;
          plate.text = workflow.plateNumber;
          plate.ocrConfidence = null;
          if (workflow.rawTextValues.length > 0) {
            plate.recognizedPlates = workflow.rawTextValues.map((text, index) => ({
              plateNumber: text && !/^unreadable$/i.test(text) ? text : null,
              confidence: workflow.boxes[index]?.confidence ?? null,
              texts: text ? [text] : [],
              scores: [],
              box: workflow.boxes[index] ? {
                x: workflow.boxes[index].x,
                y: workflow.boxes[index].y,
                width: workflow.boxes[index].width,
                height: workflow.boxes[index].height,
                confidence: workflow.boxes[index].confidence,
                label: workflow.boxes[index].label,
              } : null,
            }));
          }
        }
      } else if (!USE_LOCAL_PADDLE_OCR) {
        // No plate boxes from workflow; keep workflow status/details.
        plate.status = workflow.status;
        plate.plateNumber = workflow.plateNumber;
        plate.confidence = workflow.confidence;
        plate.text = workflow.plateNumber;
      }
    }
  } catch (e: any) {
    plate = {
      status: 'Recognition Failed',
      plateNumber: null,
      confidence: null,
      boxes: [],
      engine: plateDetectorProvider === 'yolo11' ? 'yolo11+paddleocr' : (USE_LOCAL_PADDLE_OCR ? 'paddleocr' : 'roboflow'),
      error: e?.message || 'Plate recognition failed',
    };
  }

  // Compatibility aliases for requested status names.
  if (plate.status === 'Text Recognized') {
    plate.text = plate.text ?? plate.plateNumber;
  }
  const primaryPlateBox = plate.boxes[0] || null;
  const normalizedPlateStatus =
    plate.status === 'Text Recognized' ? 'recognized'
    : plate.status === 'Plate Detected' ? 'detected'
    : plate.status === 'No Plate Found' ? 'no_plate_detected'
    : plate.status === 'Recognition Failed' ? 'recognition_failed'
    : String(plate.status || '').toLowerCase();

  const event: DetectionEventRecord & { plate?: PlateResult } = {
    id,
    timestamp,
    cameraId: input.cameraId,
    gateId: input.gateId ?? null,
    provider: result.provider,
    modelId: result.modelId,
    modelVersion: result.modelVersion,
    decision,
    reason,
    confidence: primary?.confidence ?? null,
    primaryClass: primary?.classLabel ?? null,
    snapshotPath: null,
    boxes: filtered,
    plate,
  };

  // Testing mode: keep results in memory only (no DB persistence).
  sessionEvents.unshift(event);
  if (sessionEvents.length > MAX_SESSION_EVENTS) sessionEvents.length = MAX_SESSION_EVENTS;
  sessionDetectionCount += filtered.length;

  const combinedModel = plateDetectorProvider === 'yolo11' ? 'YOLO11 + PaddleOCR' : result.modelId;

  return {
    success: true,
    model: combinedModel,
    modelVersion: result.modelVersion,
    provider: result.provider,
    timestamp,
    cameraId: input.cameraId,
    detections: filtered.map((b) => ({
      class: b.classLabel,
      confidence: b.confidence,
      boundingBox: { x: b.x, y: b.y, width: b.width, height: b.height },
    })),
    totalDetections: filtered.length,
    plate,
    plateText: plate.plateNumber,
    detection: {
      confidence: primaryPlateBox?.confidence ?? plate.detectionConfidence ?? null,
      boundingBox: primaryPlateBox ? {
        x1: primaryPlateBox.x,
        y1: primaryPlateBox.y,
        x2: primaryPlateBox.x + primaryPlateBox.width,
        y2: primaryPlateBox.y + primaryPlateBox.height,
      } : null,
    },
    ocr: {
      text: plate.plateNumber,
      confidence: plate.ocrConfidence ?? plate.confidence ?? null,
    },
    status: normalizedPlateStatus,
    event,
  };
}

export function listDetectionEvents(limit = 50, cameraId?: string) {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const rows = cameraId ? sessionEvents.filter((e) => e.cameraId === cameraId) : sessionEvents;
  return rows.slice(0, safeLimit);
}

export function getDetectionEvent(id: string) {
  return sessionEvents.find((e) => e.id === id) ?? null;
}
