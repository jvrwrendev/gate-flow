import { getSetting } from '../../db/database.ts';
import { env } from '../../config/env.ts';
import { getInferenceProvider } from '../inference/index.ts';
import type { DetectionBox } from '../inference/types.ts';
import { recognizePlateFromImage } from '../inference/RoboflowWorkflowOcrService.ts';
import { recognizePlatesWithPaddleOcr } from '../ocr/PaddleOcrService.ts';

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
  status: 'Processing' | 'Text Recognized' | 'Plate Detected' | 'No Plate Found' | 'Recognition Failed';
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

  // Best-effort plate recognition: Roboflow detects plates, then OCR reads them.
  // Switch is controlled by USE_LOCAL_PADDLE_OCR above (local PaddleOCR code is kept).
  // Never fail vehicle detection because plate detection or OCR failed.
  let plate: PlateResult;
  try {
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

        if (paddle.best?.plateNumber) {
          plate.status = 'Text Recognized';
          plate.plateNumber = paddle.best.plateNumber;
          plate.confidence = paddle.best.confidence;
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
    }
  } catch (e: any) {
    plate = {
      status: 'Recognition Failed',
      plateNumber: null,
      confidence: null,
      boxes: [],
      engine: USE_LOCAL_PADDLE_OCR ? 'paddleocr' : 'roboflow',
      error: e?.message || 'Plate recognition failed',
    };
  }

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

  return {
    success: true,
    model: result.modelId,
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
