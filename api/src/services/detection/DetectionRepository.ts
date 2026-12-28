import { getSupabaseAdmin } from '../supabase.ts';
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
  gate_id: string | null;
  provider: string;
  model_id: string;
  model_version: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primary_class: string | null;
  snapshot_path: string | null;
  raw_payload_json: any;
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
  event_id: string;
  class_label: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

function table(name: 'detection_events' | 'detection_boxes'): any {
  return getSupabaseAdmin().from(name as any);
}

function parseJson(value: any): any {
  if (value == null) return null;
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return null; }
  }
  return value;
}

function normalizePlate(value: string | null | undefined): string | null {
  const normalized = String(value ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return normalized || null;
}

function payloadFor(input: CaptureWriteInput) {
  return {
    plate: input.plate,
    imageWidth: input.imageWidth,
    imageHeight: input.imageHeight,
    captureStatus: input.captureStatus,
    source: input.source,
    trackId: input.trackId,
  };
}

function rowFor(input: CaptureWriteInput) {
  return {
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
    plate_number_normalized: normalizedPlateValue(input.plateNumber),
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
    updated_at: new Date().toISOString(),
  };
}

function normalizedPlateValue(value: string | null | undefined): string | null {
  return normalizePlate(value);
}

function unwrap<T>(result: { data: T | null; error: { message: string } | null }, context: string): T {
  if (result.error) throw new Error(`${context}: ${result.error.message}`);
  if (result.data == null) throw new Error(`${context}: no data returned`);
  return result.data;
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
    croppedImage: null,
  };
}

async function loadBoxes(eventId: string): Promise<DetectionBoxRecord[]> {
  const rows = unwrap(
    await table('detection_boxes')
      .select('class_label, confidence, x, y, width, height')
      .eq('event_id', eventId)
      .order('id', { ascending: true }),
    'Failed to load detection boxes',
  ) as DetectionBoxRow[];
  return rows.map((row) => ({
    classLabel: row.class_label,
    confidence: Number(row.confidence ?? 0),
    x: Number(row.x ?? 0),
    y: Number(row.y ?? 0),
    width: Number(row.width ?? 0),
    height: Number(row.height ?? 0),
  }));
}

async function mapRow(row: DetectionEventRow): Promise<DetectionEventRecord> {
  const payload = parseJson(row.raw_payload_json);
  const plate = normalizePlateResult(row, payload);
  const boxes = await loadBoxes(row.id);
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

async function insertBoxes(eventId: string, boxes: DetectionBoxRecord[]) {
  if (boxes.length === 0) return;
  const rows = boxes.map((box) => ({
    event_id: eventId,
    class_label: String(box.classLabel || 'Unknown'),
    confidence: Number(box.confidence ?? 0),
    x: Number(box.x ?? 0),
    y: Number(box.y ?? 0),
    width: Math.max(0, Number(box.width ?? 0)),
    height: Math.max(0, Number(box.height ?? 0)),
  }));
  unwrap(await table('detection_boxes').insert(rows), 'Failed to save detection boxes');
}

export async function getCaptureEvent(id: string): Promise<DetectionEventRecord | null> {
  const row = unwrap(
    await table('detection_events').select('*').eq('id', id).maybeSingle(),
    'Failed to load detection event',
  ) as DetectionEventRow | null;
  return row ? mapRow(row) : null;
}

export async function listCaptureEvents(limit = 50, cameraId?: string): Promise<DetectionEventRecord[]> {
  const safeLimit = Math.max(1, Math.min(1000, Math.floor(Number(limit) || 50)));
  let query = table('detection_events')
    .select('*')
    .order('timestamp', { ascending: false })
    .order('id', { ascending: false })
    .limit(safeLimit);
  if (cameraId) query = query.eq('camera_id', cameraId);
  const rows = unwrap(await query, 'Failed to list detection events') as DetectionEventRow[];
  return Promise.all(rows.map(mapRow));
}

export async function getCaptureCount(cameraId?: string): Promise<number> {
  let query = table('detection_events').select('id', { count: 'exact', head: true });
  if (cameraId) query = query.eq('camera_id', cameraId);
  const result = await query;
  if (result.error) throw new Error(`Failed to count detection events: ${result.error.message}`);
  return Number(result.count || 0);
}

export type CaptureDeleteTarget = {
  id: string;
  snapshotPath: string | null;
  vehicleImagePath: string | null;
  plateImagePath: string | null;
};

export async function listCaptureDeleteTargets(ids: string[]): Promise<CaptureDeleteTarget[]> {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0)));
  if (unique.length === 0) return [];
  const rows = unwrap(
    await table('detection_events')
      .select('id, snapshot_path, vehicle_image_path, plate_image_path')
      .in('id', unique),
    'Failed to load detection records for deletion',
  ) as Array<{ id: string; snapshot_path: string | null; vehicle_image_path: string | null; plate_image_path: string | null }>;
  return rows.map((row) => ({
    id: row.id,
    snapshotPath: row.snapshot_path ?? null,
    vehicleImagePath: row.vehicle_image_path ?? null,
    plateImagePath: row.plate_image_path ?? null,
  }));
}

export async function deleteCaptureEvents(ids: string[]): Promise<string[]> {
  const unique = Array.from(new Set(ids.filter((id) => typeof id === 'string' && id.trim().length > 0)));
  if (unique.length === 0) return [];
  const rows = unwrap(
    await table('detection_events').delete().in('id', unique).select('id'),
    'Failed to delete detection events',
  ) as Array<{ id: string }>;
  return rows.map((r) => r.id);
}

export async function listAllCaptureDeleteTargets(): Promise<CaptureDeleteTarget[]> {
  const rows = unwrap(
    await table('detection_events').select('id, snapshot_path, vehicle_image_path, plate_image_path'),
    'Failed to load detection records for deletion',
  ) as Array<{ id: string; snapshot_path: string | null; vehicle_image_path: string | null; plate_image_path: string | null }>;
  return rows.map((row) => ({
    id: row.id,
    snapshotPath: row.snapshot_path ?? null,
    vehicleImagePath: row.vehicle_image_path ?? null,
    plateImagePath: row.plate_image_path ?? null,
  }));
}

export async function deleteAllCaptureEvents(): Promise<number> {
  // Supabase/PostgREST requires a filter for delete; use a broad id-not-null condition via neq empty string.
  const rows = unwrap(
    await table('detection_events').delete().neq('id', '').select('id'),
    'Failed to delete detection events',
  ) as Array<{ id: string }>;
  return rows.length;
}

export async function insertOrUpdateCapture(input: CaptureWriteInput): Promise<{ created: boolean; record: DetectionEventRecord }> {
  const inserted = await table('detection_events').insert(rowFor(input)).select('id').maybeSingle();
  if (inserted.error && /duplicate key|unique constraint/i.test(inserted.error.message) && input.trackId) {
    const existing = unwrap(
      await table('detection_events').select('id').eq('camera_id', input.cameraId).eq('track_id', input.trackId).maybeSingle(),
      'Failed to load existing passage',
    ) as { id: string } | null;
    if (existing) {
      const record = await getCaptureEvent(existing.id);
      if (record) return { created: false, record };
    }
    throw new Error('Capture record could not be inserted or found');
  }
  if (inserted.error) throw new Error(`Failed to insert detection event: ${inserted.error.message}`);
  if (!inserted.data) throw new Error('Failed to insert detection event: no data returned');

  try {
    await insertBoxes(input.id, input.boxes);
  } catch (error: any) {
    console.warn('[detections] box persistence failed', error);
  }
  const record = await getCaptureEvent(input.id);
  if (!record) throw new Error('Capture record was inserted but could not be reloaded');
  return { created: true, record };
}

export async function updateCapture(id: string, input: CaptureWriteInput): Promise<DetectionEventRecord> {
  unwrap(
    await table('detection_events').update(rowFor(input)).eq('id', id),
    'Failed to update detection event',
  );
  await table('detection_boxes').delete().eq('event_id', id);
  await insertBoxes(id, input.boxes);
  const record = await getCaptureEvent(id);
  if (!record) throw new Error('Capture record was updated but could not be reloaded');
  return record;
}
