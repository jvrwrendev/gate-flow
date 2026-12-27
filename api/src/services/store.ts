import { env } from '../config/env.ts';
import { getSupabaseAdmin } from './supabase.ts';
import { uid } from '../utils/id.ts';

function table(name: string): any {
  return getSupabaseAdmin().from(name as any);
}
function unwrap<T>(result: { data: T | null; error: { message: string } | null }, context: string): T {
  if (result.error) throw new Error(`${context}: ${result.error.message}`);
  if (result.data == null) throw new Error(`${context}: no data returned`);
  return result.data;
}
function ok(result: { error: { message: string } | null }, context: string) {
  if (result.error) throw new Error(`${context}: ${result.error.message}`);
}
const nowIso = () => new Date().toISOString();

export type CameraRow = {
  id: string; name: string; location: string; gate_id: string;
  source_type: string; source_url: string; enabled: number | boolean;
  last_status: string; last_seen_at: string | null; last_error: string | null;
};

function normalizeCamera(row: any): CameraRow {
  return { ...row, enabled: row?.enabled ? 1 : 0 };
}

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const res = await table('app_settings').select('value_json').eq('key', key).maybeSingle();
  ok(res, 'Failed to load setting');
  if (!res.data) return fallback;
  const v = (res.data as any).value_json;
  if (v == null) return fallback;
  if (typeof v === 'string') { try { return JSON.parse(v) as T; } catch { return fallback; } }
  return v as T;
}

export async function setSetting(key: string, value: unknown): Promise<void> {
  ok(await table('app_settings').upsert({ key, value_json: value, updated_at: nowIso() }, { onConflict: 'key' }), 'Failed to save setting');
}

export async function seedIfEmpty(): Promise<void> {
  const cameras = await table('cameras').select('id').limit(1);
  ok(cameras, 'Failed to check cameras');
  if (!cameras.data || cameras.data.length === 0) {
    ok(await table('cameras').insert([
      { id: 'CAM-01', name: 'Entrance LPR Camera', location: 'Main Entrance · Pole A', gate_id: 'GT-01', source_type: 'http-snapshot', source_url: process.env.CAM_01_SOURCE_URL || '', enabled: true, last_status: 'Unknown', last_seen_at: null, last_error: null },
      { id: 'CAM-02', name: 'Exit LPR Camera', location: 'Main Exit · Pole B', gate_id: 'GT-02', source_type: 'http-snapshot', source_url: process.env.CAM_02_SOURCE_URL || '', enabled: true, last_status: 'Unknown', last_seen_at: null, last_error: null },
    ]), 'Failed to seed cameras');
  }

  const models = await table('ai_models').select('id').limit(1);
  ok(models, 'Failed to check AI models');
  if (!models.data || models.data.length === 0) {
    ok(await table('ai_models').insert({
      id: 'MDL-ROBOFLOW-RFDETR', provider: env.aiProvider, model_id: env.roboflowModelId, version: env.roboflowModelVersion,
      workspace: env.roboflowWorkspace, status: 'Active', supported_classes: JSON.stringify([]), created_at: nowIso(), updated_at: nowIso(),
    }), 'Failed to seed AI model');
  } else {
    // Keep configured model row in sync when env changes.
    ok(await table('ai_models').upsert({
      id: 'MDL-ROBOFLOW-RFDETR', provider: env.aiProvider, model_id: env.roboflowModelId, version: env.roboflowModelVersion,
      workspace: env.roboflowWorkspace, status: 'Active', supported_classes: JSON.stringify([]), updated_at: nowIso(), created_at: nowIso(),
    }, { onConflict: 'id' }), 'Failed to sync AI model');
    await table('ai_models').delete().eq('id', 'MDL-ROBOFLOW-VEHICLE');
  }

  const settings = await table('app_settings').select('key').eq('key', 'detection').maybeSingle();
  ok(settings, 'Failed to check settings');
  if (!settings.data) {
    await setSetting('detection', {
      confidenceThreshold: env.confidenceThreshold,
      duplicateWindowSeconds: env.duplicateWindowSeconds,
      frameSampleMs: env.cameraFrameSampleMs,
      autoOpenOnAuthorized: false,
    });
  }

  const gates = await table('gates').select('id').limit(1);
  ok(gates, 'Failed to check gates');
  if (!gates.data || gates.data.length === 0) {
    ok(await table('gates').insert([
      { id:'GT-01', name:'Main Entrance', location:'North Wing · Visitor & Resident Entry', camera_id:'CAM-01', status:'Online', barrier:'CLOSED', mode:'AUTOMATIC', vehicle_presence_detected:false, safety_sensor_status:'Clear', last_activity: nowIso() },
      { id:'GT-02', name:'Main Exit', location:'North Wing · All Vehicle Exit', camera_id:'CAM-02', status:'Online', barrier:'CLOSED', mode:'AUTOMATIC', vehicle_presence_detected:false, safety_sensor_status:'Clear', last_activity: nowIso() },
    ]), 'Failed to seed gates');
  }
}

export async function listModels() {
  return unwrap(await table('ai_models').select('*').order('created_at', { ascending: false }), 'Failed to list AI models') as any[];
}

export async function listCameras(): Promise<CameraRow[]> {
  const rows = unwrap(await table('cameras').select('*').order('id', { ascending: true }), 'Failed to list cameras') as any[];
  return rows.map(normalizeCamera);
}
export async function getCamera(id: string): Promise<CameraRow | undefined> {
  const res = await table('cameras').select('*').eq('id', id).maybeSingle();
  ok(res, 'Failed to load camera');
  const row = (res.data as any);
  return row ? normalizeCamera(row) : undefined;
}
export async function updateCamera(id: string, patch: Partial<Pick<CameraRow,'name'|'location'|'gate_id'|'source_type'|'source_url'|'enabled'>>) {
  const existing = await getCamera(id);
  if (!existing) return null;
  const next = { ...existing, ...patch };
  ok(await table('cameras').update({
    name: next.name, location: next.location, gate_id: next.gate_id, source_type: next.source_type, source_url: next.source_url, enabled: Boolean(next.enabled),
  }).eq('id', id), 'Failed to update camera');
  return getCamera(id);
}
export async function markCameraStatus(cameraId: string, status: 'Online' | 'Offline' | 'Error' | 'Unknown', error?: string | null) {
  const now = nowIso();
  const existing = await getCamera(cameraId);
  ok(await table('cameras').update({
    last_status: status,
    last_seen_at: status === 'Online' ? now : (existing?.last_seen_at ?? null),
    last_error: error ?? null,
  }).eq('id', cameraId), 'Failed to update camera status');

  const runtimeRes = await table('camera_runtime_status').select('last_frame_at,last_inference_at').eq('camera_id', cameraId).maybeSingle();
  ok(runtimeRes, 'Failed to load camera runtime status');
  const prev = (runtimeRes.data as any) || {};
  ok(await table('camera_runtime_status').upsert({
    camera_id: cameraId,
    connected: status === 'Online',
    last_frame_at: status === 'Online' ? now : (prev.last_frame_at ?? null),
    last_inference_at: prev.last_inference_at ?? null,
    last_error: error ?? null,
    updated_at: now,
  }, { onConflict: 'camera_id' }), 'Failed to update camera runtime status');
}
export async function getCameraRuntimeStatus(cameraId: string) {
  const res = await table('camera_runtime_status').select('*').eq('camera_id', cameraId).maybeSingle();
  ok(res, 'Failed to load camera runtime status');
  return (res.data as any) ?? null;
}

export async function getGate(gateId: string) {
  const res = await table('gates').select('*').eq('id', gateId).maybeSingle();
  ok(res, 'Failed to load gate');
  return (res.data as any) ?? null;
}
export async function listGates() {
  return unwrap(await table('gates').select('*').order('id', { ascending: true }), 'Failed to list gates') as any[];
}
export async function updateGate(gateId: string, patch: Record<string, any>) {
  ok(await table('gates').update(patch).eq('id', gateId), 'Failed to update gate');
  return getGate(gateId);
}
export async function insertGateEvent(event: any) {
  ok(await table('gate_events').insert({ id: uid('GEVT'), ...event }), 'Failed to insert gate event');
}
export async function listGateEvents(gateId?: string, limit = 50) {
  const lim = Math.max(1, Math.min(200, limit));
  let q = table('gate_events').select('*').order('timestamp', { ascending: false }).limit(lim);
  if (gateId) q = q.eq('gate_id', gateId);
  return unwrap(await q, 'Failed to list gate events') as any[];
}
