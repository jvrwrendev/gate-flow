import { getSetting } from '../../db/database.ts';
import { env } from '../../config/env.ts';
import { getInferenceProvider } from '../inference/index.ts';
import type { DetectionBox } from '../inference/types.ts';
import { recognizePlateFromImage, type PlateOcrResult } from '../inference/RoboflowWorkflowOcrService.ts';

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
  const result = await provider.detectImage({ imageBase64: input.imageBase64, mimeType: input.mimeType });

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

  // Best-effort OCR: never fail vehicle detection because OCR failed.
  let plate: PlateResult;
  try {
    const ocr = await recognizePlateFromImage({ imageBase64: input.imageBase64, mimeType: input.mimeType });
    plate = {
      status: ocr.status,
      plateNumber: ocr.plateNumber,
      confidence: ocr.confidence,
      boxes: ocr.boxes,
      ...(ocr.error ? { error: ocr.error } : {}),
    };
  } catch (e: any) {
    plate = {
      status: 'Recognition Failed',
      plateNumber: null,
      confidence: null,
      boxes: [],
      error: e?.message || 'OCR workflow failed',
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
