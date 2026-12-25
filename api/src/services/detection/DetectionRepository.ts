import { db } from '../../db/database.ts';
import type {
  CaptureDirection,
  DetectionBoxRecord,
  DetectionEventRecord,
  PlateResult,
} from './types.ts';

export type CaptureWriteInput = {
  id: string;
  timestamp: string;
  cameraId: string;
  cameraName: string;
  gateId: string | null;
  direction: CaptureDirection;
  provider: string;
  modelId: string;
  modelVersion: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primaryClass: string | null;
  vehicleType: string | null;
  vehicleColor: string | null;
  plateNumber: string | null;
  plateDetectionConfidence: number | null;
  ocrConfidence: number | null;
  ocrStatus: string | null;
  snapshotPath: string | null;
  vehicleImagePath: string | null;
  plateImagePath: string | null;
  source: string;
  trackId: string | null;
  captureStatus: string | null;
  imageWidth: number | null;
  imageHeight: number | null;
  boxes: DetectionBoxRecord[];
  plate: PlateResult;
};

type DetectionEventRow = {
  id: string;
  timestamp: string;
  camera_id: string;
  gate_id: string;
  provider: string;
  model_id: string;
  model_version: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primary_class: string | null;
  snapshot_path: string | null;
  raw_payload_json: string | null;
  camera_name: string | null;
  direction: string | null;
  vehicle_type: string | null;
  vehicle_color: string | null;
  plate_number: string | null;
  plate_number_normalized: string | null;
  ocr_status: string | null;
  plate_detection_confidence: number | null;
  ocr_confidence: number | null;
  vehicle_image_path: string | null;
  plate_image_path: string | null;
  track_id: string | null;
  source: string | null;
  image_width: number | null;
  image_height: number | null;
  capture_status: string | null;
  updated_at: string | null;
};

type DetectionBoxRow = {
  class_label: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

function safeParseJson(value: string | null | undefined): any {
  if (!value) return null;
  try { return JSON.parse(value); } catch { return null; }
}

function getBoxes(eventId: string): DetectionBoxRecord[] {
  const rows = db.prepare(
    'SELECT class_label, confidence, x, y, width, height FROM detection_boxes WHERE event_id = ? ORDER BY id ASC'
  ).all(eventId) as DetectionBoxRow[];
  return rows.map((row) => ({
    classLabel: row.class_label,
    confidence: Number(row.confidence ?? 0),
    x: Number(row.x ?? 0),
    y: Number(row.y ?? 0),
    width: Number(row.width ?? 0),
    height: Number(row.height ?? 0),
  }));
}

function normalizePlateResult(row: DetectionEventRow, payload: any): PlateResult {
  const rawPlate = payload?.plate;
  const plateBoxes = Array.isArray(rawPlate?.boxes) ? rawPlate.boxes : [];
  const status = (rawPlate?.status || row.ocr_status || 'No Plate Found') as PlateResult['status'];
  const plateNumber = rawPlate?.plateNumber ?? row.plate_number ?? null;
  const ocrConfidence = rawPlate?.ocrConfidence ?? rawPlate?.confidence ?? row.ocr_confidence ?? null;
  const detectionConfidence = rawPlate?.detectionConfidence ?? row.plate_detection_confidence ?? null;
  return {
    ...(rawPlate && typeof rawPlate === 'object' ? rawPlate : {}),
    status,
    plateNumber,
    confidence: rawPlate?.confidence ?? ocrConfidence,
    boxes: plateBoxes,
    detectionConfidence,
    ocrConfidence,
    // Saved plate images are served through the image endpoint, never stored as base64 in SQLite.
    croppedImage: null,
  };
}

function mapRow(row: DetectionEventRow): DetectionEventRecord {
  const payload = safeParseJson(row.raw_payload_json);
  const plate = normalizePlateResult(row, payload);
  const boxes = getBoxes(row.id);
  const vehicleImagePath = row.vehicle_image_path || row.snapshot_path || null;
  const snapshotPath = row.snapshot_path || null;
  const plateImagePath = row.plate_image_path || null;
  const encodedId = encodeURIComponent(row.id);
  return {
    id: row.id,
    timestamp: row.timestamp,
    cameraId: row.camera_id,
    cameraName: row.camera_name || row.camera_id,
    gateId: row.gate_id || null,
    direction: row.direction === 'EXIT' ? 'EXIT' : 'ENTRY',
    provider: row.provider,
    modelId: row.model_id,
    modelVersion: row.model_version,
    decision: row.decision,
    reason: row.reason,
    confidence: row.confidence,
    primaryClass: row.primary_class,
    vehicleType: row.vehicle_type || row.primary_class || null,
    vehicleColor: row.vehicle_color || null,
    plateNumber: row.plate_number ?? plate.plateNumber ?? null,
    plateDetectionConfidence: row.plate_detection_confidence ?? plate.detectionConfidence ?? null,
    ocrConfidence: row.ocr_confidence ?? plate.ocrConfidence ?? null,
    ocrStatus: row.ocr_status || plate.status || null,
    snapshotPath,
    vehicleImagePath,
    plateImagePath,
    frameWidth: row.image_width != null && Number(row.image_width) > 0 ? Number(row.image_width) : null,
    frameHeight: row.image_height != null && Number(row.image_height) > 0 ? Number(row.image_height) : null,
    vehicleImageUrl: vehicleImagePath ? `/api/detections/${encodedId}/image/vehicle` : null,
    frameImageUrl: snapshotPath ? `/api/detections/${encodedId}/image/frame` : null,
    plateImageUrl: plateImagePath ? `/api/detections/${encodedId}/image/plate` : null,
    source: row.source || 'camera',
    trackId: row.track_id || null,
    captureStatus: row.capture_status || null,
    boxes,
    plate,
  };
}

function insertBoxes(eventId: string, boxes: DetectionBoxRecord[]) {
  const insert = db.prepare(`INSERT INTO detection_boxes (event_id, class_label, confidence, x, y, width, height)
    VALUES (@event_id, @class_label, @confidence, @x, @y, @width, @height)`);
  for (const box of boxes) {
    insert.run({
      event_id: eventId,
      class_label: String(box.classLabel || 'Unknown'),
      confidence: Number(box.confidence ?? 0),
      x: Number(box.x ?? 0),
      y: Number(box.y ?? 0),
      width: Math.max(0, Number(box.width ?? 0)),
      height: Math.max(0, Number(box.height ?? 0)),
    });
  }
}

function payloadFor(input: CaptureWriteInput) {
  return JSON.stringify({
    plate: input.plate,
    imageWidth: input.imageWidth,
    imageHeight: input.imageHeight,
    captureStatus: input.captureStatus,
    source: input.source,
    trackId: input.trackId,
  });
}

function normalizedPlate(value: string | null | undefined): string | null {
  const normalized = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized || null;
}

export function insertOrUpdateCapture(input: CaptureWriteInput): { created: boolean; record: DetectionEventRecord } {
  const now = new Date().toISOString();
  const params = {
    id: input.id,
    timestamp: input.timestamp,
    camera_id: input.cameraId,
    gate_id: input.gateId || '',
    provider: input.provider,
    model_id: input.modelId,
    model_version: input.modelVersion,
    decision: input.decision,
    reason: input.reason,
    confidence: input.confidence,
    primary_class: input.primaryClass,
    snapshot_path: input.snapshotPath,
    raw_payload_json: payloadFor(input),
    dedupe_key: input.trackId ? `${input.cameraId}:${input.trackId}` : null,
    camera_name: input.cameraName,
    direction: input.direction,
    vehicle_type: input.vehicleType,
    vehicle_color: input.vehicleColor,
    plate_number: input.plateNumber,
    plate_number_normalized: normalizedPlate(input.plateNumber),
    ocr_status: input.ocrStatus,
    plate_detection_confidence: input.plateDetectionConfidence,
    ocr_confidence: input.ocrConfidence,
    vehicle_image_path: input.vehicleImagePath,
    plate_image_path: input.plateImagePath,
    track_id: input.trackId,
    source: input.source,
    image_width: input.imageWidth,
    image_height: input.imageHeight,
    capture_status: input.captureStatus,
    updated_at: now,
  };

  const info = db.prepare(`INSERT OR IGNORE INTO detection_events (
    id, timestamp, camera_id, gate_id, provider, model_id, model_version, decision, reason,
    confidence, primary_class, snapshot_path, raw_payload_json, dedupe_key,
    camera_name, direction, vehicle_type, vehicle_color, plate_number, plate_number_normalized,
    ocr_status, plate_detection_confidence, ocr_confidence, vehicle_image_path, plate_image_path,
    track_id, source, image_width, image_height, capture_status, updated_at
  ) VALUES (
    @id, @timestamp, @camera_id, @gate_id, @provider, @model_id, @model_version, @decision, @reason,
    @confidence, @primary_class, @snapshot_path, @raw_payload_json, @dedupe_key,
    @camera_name, @direction, @vehicle_type, @vehicle_color, @plate_number, @plate_number_normalized,
    @ocr_status, @plate_detection_confidence, @ocr_confidence, @vehicle_image_path, @plate_image_path,
    @track_id, @source, @image_width, @image_height, @capture_status, @updated_at
  )`).run(params);

  if (Number(info.changes) > 0) {
    if (input.boxes.length > 0) {
      db.exec('BEGIN');
      try {
        insertBoxes(input.id, input.boxes);
        db.exec('COMMIT');
      } catch (error) {
        try { db.exec('ROLLBACK'); } catch { /* ignore */ }
        // Keep the parent record even if box persistence fails; boxes can be updated later.
        console.warn('[detections] box persistence failed', error);
      }
    }
    const record = getCaptureEvent(input.id);
    if (!record) throw new Error('Capture record was inserted but could not be reloaded');
    return { created: true, record };
  }

  // The unique (camera_id, track_id) index rejected a duplicate; return the existing passage row.
  const existing = input.trackId
    ? db.prepare('SELECT id FROM detection_events WHERE camera_id = ? AND track_id = ?').get(input.cameraId, input.trackId) as { id: string } | undefined
    : undefined;
  if (existing) {
    const record = getCaptureEvent(existing.id);
    if (record) return { created: false, record };
  }
  throw new Error('Capture record could not be inserted or found');
}

export function updateCapture(id: string, input: CaptureWriteInput): DetectionEventRecord {
  const now = new Date().toISOString();
  db.prepare(`UPDATE detection_events SET
    provider = @provider,
    model_id = @model_id,
    model_version = @model_version,
    decision = @decision,
    reason = @reason,
    confidence = @confidence,
    primary_class = @primary_class,
    snapshot_path = @snapshot_path,
    raw_payload_json = @raw_payload_json,
    camera_name = @camera_name,
    direction = @direction,
    vehicle_type = @vehicle_type,
    vehicle_color = @vehicle_color,
    plate_number = @plate_number,
    plate_number_normalized = @plate_number_normalized,
    ocr_status = @ocr_status,
    plate_detection_confidence = @plate_detection_confidence,
    ocr_confidence = @ocr_confidence,
    vehicle_image_path = @vehicle_image_path,
    plate_image_path = @plate_image_path,
    source = @source,
    image_width = @image_width,
    image_height = @image_height,
    capture_status = @capture_status,
    updated_at = @updated_at
    WHERE id = @id`).run({
    id,
    provider: input.provider,
    model_id: input.modelId,
    model_version: input.modelVersion,
    decision: input.decision,
    reason: input.reason,
    confidence: input.confidence,
    primary_class: input.primaryClass,
    snapshot_path: input.snapshotPath,
    raw_payload_json: payloadFor(input),
    camera_name: input.cameraName,
    direction: input.direction,
    vehicle_type: input.vehicleType,
    vehicle_color: input.vehicleColor,
    plate_number: input.plateNumber,
    plate_number_normalized: normalizedPlate(input.plateNumber),
    ocr_status: input.ocrStatus,
    plate_detection_confidence: input.plateDetectionConfidence,
    ocr_confidence: input.ocrConfidence,
    vehicle_image_path: input.vehicleImagePath,
    plate_image_path: input.plateImagePath,
    source: input.source,
    image_width: input.imageWidth,
    image_height: input.imageHeight,
    capture_status: input.captureStatus,
    updated_at: now,
  });

  if (input.boxes.length > 0) {
    db.exec('BEGIN');
    try {
      db.prepare('DELETE FROM detection_boxes WHERE event_id = ?').run(id);
      insertBoxes(id, input.boxes);
      db.exec('COMMIT');
    } catch (error) {
      try { db.exec('ROLLBACK'); } catch { /* ignore */ }
      console.warn('[detections] box update failed', error);
    }
  }

  const record = getCaptureEvent(id);
  if (!record) throw new Error('Capture record was updated but could not be reloaded');
  return record;
}

export function listCaptureEvents(limit = 50, cameraId?: string): DetectionEventRecord[] {
  const safeLimit = Math.max(1, Math.min(500, Math.floor(Number(limit) || 50)));
  const rows = cameraId
    ? db.prepare('SELECT * FROM detection_events WHERE camera_id = ? ORDER BY timestamp DESC, id DESC LIMIT ?').all(cameraId, safeLimit) as DetectionEventRow[]
    : db.prepare('SELECT * FROM detection_events ORDER BY timestamp DESC, id DESC LIMIT ?').all(safeLimit) as DetectionEventRow[];
  return rows.map(mapRow);
}

export function getCaptureEvent(id: string): DetectionEventRecord | null {
  const row = db.prepare('SELECT * FROM detection_events WHERE id = ?').get(id) as DetectionEventRow | undefined;
  return row ? mapRow(row) : null;
}

export function getCaptureCount(cameraId?: string): number {
  const row = cameraId
    ? db.prepare('SELECT COUNT(*) AS c FROM detection_events WHERE camera_id = ?').get(cameraId) as { c: number }
    : db.prepare('SELECT COUNT(*) AS c FROM detection_events').get() as { c: number };
  return Number(row?.c || 0);
}
