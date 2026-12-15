import { db, getSetting } from '../../db/database.ts';
import { env, SUPPORTED_VEHICLE_CLASSES } from '../../config/env.ts';
import { getInferenceProvider } from '../inference/index.ts';
import type { DetectionBox } from '../inference/types.ts';
import { uid } from '../../utils/id.ts';

type DetectionSettings = {
  confidenceThreshold: number;
  duplicateWindowSeconds: number;
  frameSampleMs: number;
  autoOpenOnAuthorized: boolean;
};

export type DetectionEventRecord = {
  id: string;
  timestamp: string;
  cameraId: string;
  gateId: string;
  provider: string;
  modelId: string;
  modelVersion: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primaryClass: string | null;
  snapshotPath: string | null;
  boxes: Array<{ classLabel: string; confidence: number; x: number; y: number; width: number; height: number }>;
};

function getSettings(): DetectionSettings {
  return getSetting<DetectionSettings>('detection', {
    confidenceThreshold: env.confidenceThreshold,
    duplicateWindowSeconds: env.duplicateWindowSeconds,
    frameSampleMs: env.cameraFrameSampleMs,
    autoOpenOnAuthorized: false,
  });
}

function clamp01(n: number) { return Math.max(0, Math.min(1, n)); }

function isSupportedClass(label: string) {
  return SUPPORTED_VEHICLE_CLASSES.some(c => c.toLowerCase() === label.toLowerCase());
}

function primaryFromBoxes(boxes: DetectionBox[]) {
  if (boxes.length === 0) return null;
  return [...boxes].sort((a,b)=>b.confidence-a.confidence)[0];
}

function makeDedupeKey(cameraId: string, primaryClass: string | null) {
  return `${cameraId}|${(primaryClass || 'none').toLowerCase()}`;
}

function isDuplicate(cameraId: string, primaryClass: string | null, windowSeconds: number) {
  const key = makeDedupeKey(cameraId, primaryClass);
  const since = new Date(Date.now() - windowSeconds * 1000).toISOString();
  const row = db.prepare(`SELECT id FROM detection_events WHERE dedupe_key = ? AND timestamp >= ? ORDER BY timestamp DESC LIMIT 1`).get(key, since) as { id: string } | undefined;
  return Boolean(row);
}

export async function detectFromImage(input: {
  cameraId: string;
  gateId: string;
  imageBase64: string;
  mimeType?: string;
  source?: 'manual' | 'camera' | 'upload';
}): Promise<{ event: DetectionEventRecord; duplicateSuppressed: boolean }> {
  const settings = getSettings();
  const provider = getInferenceProvider();
  const result = await provider.detectImage({ imageBase64: input.imageBase64, mimeType: input.mimeType });

  const filtered = result.boxes
    .map(b => ({ ...b, confidence: clamp01(Number(b.confidence || 0)), classLabel: b.classLabel || 'Unknown' }))
    .filter(b => b.confidence >= settings.confidenceThreshold)
    .filter(b => isSupportedClass(b.classLabel));

  const primary = primaryFromBoxes(filtered);
  const dedupeKey = makeDedupeKey(input.cameraId, primary?.classLabel ?? null);
  const duplicateSuppressed = primary ? isDuplicate(input.cameraId, primary.classLabel, settings.duplicateWindowSeconds) : false;

  const timestamp = new Date().toISOString();
  const id = uid('DET');
  let decision = 'NO_VEHICLE';
  let reason = 'No supported vehicle detected above confidence threshold.';

  if (primary) {
    decision = duplicateSuppressed ? 'DETECTED_DUPLICATE' : 'DETECTED';
    reason = duplicateSuppressed
      ? `${primary.classLabel} detected (${Math.round(primary.confidence * 100)}%) but suppressed as duplicate within ${settings.duplicateWindowSeconds}s window.`
      : `${primary.classLabel} detected (${Math.round(primary.confidence * 100)}%). Identity/authorization not verified by this model.`;
  }

  db.prepare(`INSERT INTO detection_events (id,timestamp,camera_id,gate_id,provider,model_id,model_version,decision,reason,confidence,primary_class,snapshot_path,raw_payload_json,dedupe_key)
    VALUES (@id,@timestamp,@camera_id,@gate_id,@provider,@model_id,@model_version,@decision,@reason,@confidence,@primary_class,@snapshot_path,@raw_payload_json,@dedupe_key)`).run({
    id,
    timestamp,
    camera_id: input.cameraId,
    gate_id: input.gateId,
    provider: result.provider,
    model_id: result.modelId,
    model_version: result.modelVersion,
    decision,
    reason,
    confidence: primary?.confidence ?? null,
    primary_class: primary?.classLabel ?? null,
    snapshot_path: null,
    raw_payload_json: JSON.stringify({ source: input.source || 'manual', boxesCount: filtered.length }),
    dedupe_key: dedupeKey,
  });

  const insertBox = db.prepare(`INSERT INTO detection_boxes (event_id,class_label,confidence,x,y,width,height) VALUES (@event_id,@class_label,@confidence,@x,@y,@width,@height)`);
  for (const b of filtered) {
    insertBox.run({ event_id: id, class_label: b.classLabel, confidence: b.confidence, x: b.x, y: b.y, width: b.width, height: b.height });
  }

  // Update camera runtime status
  db.prepare(`INSERT INTO camera_runtime_status (camera_id,connected,last_frame_at,last_error,last_inference_at,updated_at)
    VALUES (@camera_id,1,@last_frame_at,NULL,@last_inference_at,@updated_at)
    ON CONFLICT(camera_id) DO UPDATE SET connected=1,last_frame_at=excluded.last_frame_at,last_error=NULL,last_inference_at=excluded.last_inference_at,updated_at=excluded.updated_at`)
    .run({ camera_id: input.cameraId, last_frame_at: timestamp, last_inference_at: timestamp, updated_at: timestamp });

  const event: DetectionEventRecord = {
    id, timestamp, cameraId: input.cameraId, gateId: input.gateId,
    provider: result.provider, modelId: result.modelId, modelVersion: result.modelVersion,
    decision, reason, confidence: primary?.confidence ?? null, primaryClass: primary?.classLabel ?? null,
    snapshotPath: null,
    boxes: filtered.map(b => ({ classLabel: b.classLabel, confidence: b.confidence, x: b.x, y: b.y, width: b.width, height: b.height })),
  };

  return { event, duplicateSuppressed };
}

export function listDetectionEvents(limit = 50, cameraId?: string) {
  const safeLimit = Math.max(1, Math.min(200, limit));
  const rows = (cameraId
    ? db.prepare(`SELECT * FROM detection_events WHERE camera_id = ? ORDER BY timestamp DESC LIMIT ?`).all(cameraId, safeLimit)
    : db.prepare(`SELECT * FROM detection_events ORDER BY timestamp DESC LIMIT ?`).all(safeLimit)) as any[];
  const boxStmt = db.prepare(`SELECT class_label,confidence,x,y,width,height FROM detection_boxes WHERE event_id = ? ORDER BY confidence DESC`);
  return rows.map(r => ({
    id: r.id,
    timestamp: r.timestamp,
    cameraId: r.camera_id,
    gateId: r.gate_id,
    provider: r.provider,
    modelId: r.model_id,
    modelVersion: r.model_version,
    decision: r.decision,
    reason: r.reason,
    confidence: r.confidence,
    primaryClass: r.primary_class,
    snapshotPath: r.snapshot_path,
    boxes: (boxStmt.all(r.id) as any[]).map(b => ({ classLabel: b.class_label, confidence: b.confidence, x: b.x, y: b.y, width: b.width, height: b.height })),
  }));
}

export function getDetectionEvent(id: string) {
  const r = db.prepare(`SELECT * FROM detection_events WHERE id = ?`).get(id) as any;
  if (!r) return null;
  const boxes = (db.prepare(`SELECT class_label,confidence,x,y,width,height FROM detection_boxes WHERE event_id = ? ORDER BY confidence DESC`).all(id) as any[])
    .map(b => ({ classLabel: b.class_label, confidence: b.confidence, x: b.x, y: b.y, width: b.width, height: b.height }));
  return { ...r, cameraId: r.camera_id, gateId: r.gate_id, modelId: r.model_id, modelVersion: r.model_version, primaryClass: r.primary_class, snapshotPath: r.snapshot_path, boxes };
}
