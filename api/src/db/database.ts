import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.ts';

const dbPath = path.resolve(process.cwd(), env.databaseUrl);
fs.mkdirSync(path.dirname(dbPath), { recursive: true });

export const db = new DatabaseSync(dbPath);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS ai_models (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL,
  version TEXT NOT NULL,
  workspace TEXT,
  status TEXT NOT NULL DEFAULT 'Active',
  supported_classes TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS cameras (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  location TEXT NOT NULL,
  gate_id TEXT NOT NULL,
  source_type TEXT NOT NULL DEFAULT 'http-snapshot',
  source_url TEXT NOT NULL DEFAULT '',
  enabled INTEGER NOT NULL DEFAULT 1,
  last_status TEXT NOT NULL DEFAULT 'Unknown',
  last_seen_at TEXT,
  last_error TEXT
);

CREATE TABLE IF NOT EXISTS camera_runtime_status (
  camera_id TEXT PRIMARY KEY,
  connected INTEGER NOT NULL DEFAULT 0,
  last_frame_at TEXT,
  last_error TEXT,
  last_inference_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS detection_events (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  camera_id TEXT NOT NULL,
  gate_id TEXT NOT NULL,
  provider TEXT NOT NULL,
  model_id TEXT NOT NULL,
  model_version TEXT NOT NULL,
  decision TEXT NOT NULL,
  reason TEXT NOT NULL,
  confidence REAL,
  primary_class TEXT,
  snapshot_path TEXT,
  raw_payload_json TEXT,
  dedupe_key TEXT
);

CREATE INDEX IF NOT EXISTS idx_detection_events_ts ON detection_events(timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_detection_events_camera_ts ON detection_events(camera_id, timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_detection_events_dedupe ON detection_events(dedupe_key, timestamp DESC);

CREATE TABLE IF NOT EXISTS detection_boxes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id TEXT NOT NULL,
  class_label TEXT NOT NULL,
  confidence REAL NOT NULL,
  x REAL NOT NULL,
  y REAL NOT NULL,
  width REAL NOT NULL,
  height REAL NOT NULL,
  FOREIGN KEY(event_id) REFERENCES detection_events(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS gate_events (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  gate_id TEXT NOT NULL,
  action TEXT NOT NULL,
  source TEXT NOT NULL,
  actor TEXT,
  result TEXT NOT NULL,
  details TEXT NOT NULL,
  detection_event_id TEXT
);

CREATE TABLE IF NOT EXISTS app_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  location TEXT NOT NULL,
  camera_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'Online',
  barrier TEXT NOT NULL DEFAULT 'CLOSED',
  mode TEXT NOT NULL DEFAULT 'AUTOMATIC',
  vehicle_presence_detected INTEGER NOT NULL DEFAULT 0,
  safety_sensor_status TEXT NOT NULL DEFAULT 'Clear',
  last_activity TEXT NOT NULL
);
`);

export function getDb() { return db; }

function nowIso() { return new Date().toISOString(); }

function ensureColumn(table: string, column: string, definition: string) {
  const columns = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name: string }>;
  if (!columns.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${definition}`);
  }
}

// Additive initialization for existing databases. Keeps old session rows intact.
function initializeDetectionCaptureSchema() {
  ensureColumn('detection_events', 'camera_name', 'camera_name TEXT');
  ensureColumn('detection_events', 'direction', 'direction TEXT');
  ensureColumn('detection_events', 'vehicle_type', 'vehicle_type TEXT');
  ensureColumn('detection_events', 'vehicle_color', 'vehicle_color TEXT');
  ensureColumn('detection_events', 'plate_number', 'plate_number TEXT');
  ensureColumn('detection_events', 'plate_number_normalized', 'plate_number_normalized TEXT');
  ensureColumn('detection_events', 'ocr_status', 'ocr_status TEXT');
  ensureColumn('detection_events', 'plate_detection_confidence', 'plate_detection_confidence REAL');
  ensureColumn('detection_events', 'ocr_confidence', 'ocr_confidence REAL');
  ensureColumn('detection_events', 'vehicle_image_path', 'vehicle_image_path TEXT');
  ensureColumn('detection_events', 'plate_image_path', 'plate_image_path TEXT');
  ensureColumn('detection_events', 'track_id', 'track_id TEXT');
  ensureColumn('detection_events', 'source', 'source TEXT');
  ensureColumn('detection_events', 'image_width', 'image_width INTEGER');
  ensureColumn('detection_events', 'image_height', 'image_height INTEGER');
  ensureColumn('detection_events', 'capture_status', 'capture_status TEXT');
  ensureColumn('detection_events', 'updated_at', 'updated_at TEXT');

  db.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_detection_events_track_unique
      ON detection_events(camera_id, track_id)
      WHERE track_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS idx_detection_events_plate
      ON detection_events(plate_number_normalized, timestamp DESC);
    CREATE INDEX IF NOT EXISTS idx_detection_events_camera_ts
      ON detection_events(camera_id, timestamp DESC);
  `);
}

initializeDetectionCaptureSchema();

export function seedIfEmpty() {
  const count = (db.prepare('SELECT COUNT(*) as c FROM cameras').get() as { c: number }).c;
  if (count === 0) {
    const insert = db.prepare(`INSERT INTO cameras (id,name,location,gate_id,source_type,source_url,enabled,last_status,last_seen_at,last_error)
      VALUES (@id,@name,@location,@gate_id,@source_type,@source_url,@enabled,@last_status,@last_seen_at,@last_error)`);
    const cams = [
      { id: 'CAM-01', name: 'Entrance LPR Camera', location: 'Main Entrance · Pole A', gate_id: 'GT-01', source_type: 'http-snapshot', source_url: process.env.CAM_01_SOURCE_URL || '', enabled: 1, last_status: 'Unknown', last_seen_at: null, last_error: null },
      { id: 'CAM-02', name: 'Exit LPR Camera', location: 'Main Exit · Pole B', gate_id: 'GT-02', source_type: 'http-snapshot', source_url: process.env.CAM_02_SOURCE_URL || '', enabled: 1, last_status: 'Unknown', last_seen_at: null, last_error: null },
    ];
    for (const c of cams) insert.run(c);
  }

  const modelCount = (db.prepare('SELECT COUNT(*) as c FROM ai_models').get() as { c: number }).c;
  const modelRow = {
    id: 'MDL-ROBOFLOW-RFDETR',
    provider: env.aiProvider,
    model_id: env.roboflowModelId,
    version: env.roboflowModelVersion,
    workspace: env.roboflowWorkspace,
    status: 'Active',
    supported_classes: JSON.stringify([]), // RF-DETR: actual class names come from model predictions.
    created_at: nowIso(),
    updated_at: nowIso(),
  };
  if (modelCount === 0) {
    db.prepare(`INSERT INTO ai_models (id,provider,model_id,version,workspace,status,supported_classes,created_at,updated_at)
      VALUES (@id,@provider,@model_id,@version,@workspace,@status,@supported_classes,@created_at,@updated_at)`).run(modelRow);
  } else {
    // Keep catalog in sync when model env changes.
    db.prepare(`UPDATE ai_models SET provider=@provider, model_id=@model_id, version=@version, workspace=@workspace, supported_classes=@supported_classes, updated_at=@updated_at WHERE id=@id`).run({
      id: 'MDL-ROBOFLOW-RFDETR',
      provider: modelRow.provider,
      model_id: modelRow.model_id,
      version: modelRow.version,
      workspace: modelRow.workspace,
      supported_classes: modelRow.supported_classes,
      updated_at: modelRow.updated_at,
    });
    // Remove obsolete previous model row if present.
    db.prepare(`DELETE FROM ai_models WHERE id = ?`).run('MDL-ROBOFLOW-VEHICLE');
  }

  const settingsCount = (db.prepare('SELECT COUNT(*) as c FROM app_settings').get() as { c: number }).c;
  if (settingsCount === 0) {
    db.prepare(`INSERT INTO app_settings (key,value_json,updated_at) VALUES (@key,@value_json,@updated_at)`).run({
      key: 'detection',
      value_json: JSON.stringify({
        confidenceThreshold: env.confidenceThreshold,
        duplicateWindowSeconds: env.duplicateWindowSeconds,
        frameSampleMs: env.cameraFrameSampleMs,
        autoOpenOnAuthorized: false,
      }),
      updated_at: nowIso(),
    });
  }

  const gateCount = (db.prepare('SELECT COUNT(*) as c FROM gates').get() as { c: number }).c;
  if (gateCount === 0) {
    const ins = db.prepare(`INSERT INTO gates (id,name,location,camera_id,status,barrier,mode,vehicle_presence_detected,safety_sensor_status,last_activity)
      VALUES (@id,@name,@location,@camera_id,@status,@barrier,@mode,@vehicle_presence_detected,@safety_sensor_status,@last_activity)`);
    for (const g of [
      { id:'GT-01', name:'Main Entrance', location:'North Wing · Visitor & Resident Entry', camera_id:'CAM-01', status:'Online', barrier:'CLOSED', mode:'AUTOMATIC', vehicle_presence_detected:0, safety_sensor_status:'Clear', last_activity: nowIso() },
      { id:'GT-02', name:'Main Exit', location:'North Wing · All Vehicle Exit', camera_id:'CAM-02', status:'Online', barrier:'CLOSED', mode:'AUTOMATIC', vehicle_presence_detected:0, safety_sensor_status:'Clear', last_activity: nowIso() },
    ]) ins.run(g);
  }
}

export function getSetting<T>(key: string, fallback: T): T {
  const row = db.prepare('SELECT value_json FROM app_settings WHERE key = ?').get(key) as { value_json: string } | undefined;
  if (!row) return fallback;
  try { return JSON.parse(row.value_json) as T; } catch { return fallback; }
}

export function setSetting(key: string, value: unknown) {
  db.prepare(`INSERT INTO app_settings (key,value_json,updated_at) VALUES (@key,@value_json,@updated_at)
    ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`).run({
    key,
    value_json: JSON.stringify(value),
    updated_at: new Date().toISOString(),
  });
}
