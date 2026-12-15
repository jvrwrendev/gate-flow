import { db } from '../../db/database.ts';
import { env } from '../../config/env.ts';
import { spawn } from 'node:child_process';

export type CameraRow = {
  id: string; name: string; location: string; gate_id: string;
  source_type: string; source_url: string; enabled: number;
  last_status: string; last_seen_at: string | null; last_error: string | null;
};

export function listCameras(): CameraRow[] {
  return db.prepare('SELECT * FROM cameras ORDER BY id').all() as CameraRow[];
}

export function getCamera(id: string): CameraRow | undefined {
  return db.prepare('SELECT * FROM cameras WHERE id = ?').get(id) as CameraRow | undefined;
}

export function updateCamera(id: string, patch: Partial<Pick<CameraRow,'name'|'location'|'gate_id'|'source_type'|'source_url'|'enabled'>>) {
  const existing = getCamera(id);
  if (!existing) return null;
  const next = { ...existing, ...patch };
  db.prepare(`UPDATE cameras SET name=@name,location=@location,gate_id=@gate_id,source_type=@source_type,source_url=@source_url,enabled=@enabled WHERE id=@id`).run({
    id, name: next.name, location: next.location, gate_id: next.gate_id, source_type: next.source_type, source_url: next.source_url, enabled: next.enabled ? 1 : 0,
  });
  return getCamera(id);
}

function markCameraStatus(cameraId: string, status: 'Online' | 'Offline' | 'Error' | 'Unknown', error?: string | null) {
  const now = new Date().toISOString();
  db.prepare(`UPDATE cameras SET last_status=?, last_seen_at=?, last_error=? WHERE id=?`).run(status, status === 'Online' ? now : getCamera(cameraId)?.last_seen_at ?? null, error ?? null, cameraId);
  db.prepare(`INSERT INTO camera_runtime_status (camera_id,connected,last_frame_at,last_error,last_inference_at,updated_at)
    VALUES (@camera_id,@connected,@last_frame_at,@last_error,NULL,@updated_at)
    ON CONFLICT(camera_id) DO UPDATE SET connected=@connected, last_frame_at=COALESCE(@last_frame_at,camera_runtime_status.last_frame_at), last_error=@last_error, updated_at=@updated_at`)
    .run({ camera_id: cameraId, connected: status === 'Online' ? 1 : 0, last_frame_at: status === 'Online' ? now : null, last_error: error ?? null, updated_at: now });
}

async function fetchHttpSnapshot(url: string): Promise<Buffer> {
  const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`Snapshot HTTP ${res.status}`);
  const ab = await res.arrayBuffer();
  return Buffer.from(ab);
}

async function grabRtspFrame(url: string): Promise<Buffer> {
  // Grab a single frame using ffmpeg. Requires ffmpeg installed on host.
  return await new Promise<Buffer>((resolve, reject) => {
    const args = ['-y', '-rtsp_transport', 'tcp', '-i', url, '-frames:v', '1', '-q:v', '3', '-f', 'image2', 'pipe:1'];
    const proc = spawn(env.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const chunks: Buffer[] = [];
    let err = '';
    proc.stdout.on('data', (d) => chunks.push(Buffer.from(d)));
    proc.stderr.on('data', (d) => { err += String(d); if (err.length > 4000) err = err.slice(-4000); });
    const timer = setTimeout(() => { proc.kill('SIGKILL'); reject(new Error('ffmpeg timeout')); }, 15000);
    proc.on('error', (e) => { clearTimeout(timer); reject(new Error(`ffmpeg not available: ${e.message}`)); });
    proc.on('close', (code) => {
      clearTimeout(timer);
      if (code === 0 && chunks.length > 0) resolve(Buffer.concat(chunks));
      else reject(new Error(`ffmpeg exited ${code}: ${err.split('\n').slice(-2).join(' ').slice(0,300)}`));
    });
  });
}

export async function captureCameraFrame(cameraId: string): Promise<{ buffer: Buffer; mimeType: string; camera: CameraRow }> {
  const camera = getCamera(cameraId);
  if (!camera) throw new Error('Camera not found');
  if (!camera.enabled) throw new Error('Camera is disabled');
  const type = (camera.source_type || '').toLowerCase();
  if (type === 'usb-browser' || type === 'usb') {
    // Browser captures frames via getUserMedia and posts them to /api/detections/analyze.
    markCameraStatus(cameraId, 'Online', null);
    throw new Error('USB camera is browser-managed. Capture frames in the browser and send to /api/detections/analyze.');
  }
  if (!camera.source_url) {
    markCameraStatus(cameraId, 'Offline', 'No source URL configured');
    throw new Error('Camera source URL is not configured');
  }
  try {
    let buffer: Buffer;
    if (type === 'rtsp' || camera.source_url.toLowerCase().startsWith('rtsp://')) {
      buffer = await grabRtspFrame(camera.source_url);
    } else {
      buffer = await fetchHttpSnapshot(camera.source_url);
    }
    if (!buffer || buffer.length < 100) throw new Error('Empty frame');
    markCameraStatus(cameraId, 'Online', null);
    return { buffer, mimeType: 'image/jpeg', camera };
  } catch (e: any) {
    markCameraStatus(cameraId, 'Error', e?.message || 'Failed to capture frame');
    throw e;
  }
}

export function getCameraRuntimeStatus(cameraId: string) {
  return db.prepare('SELECT * FROM camera_runtime_status WHERE camera_id=?').get(cameraId) as any;
}
