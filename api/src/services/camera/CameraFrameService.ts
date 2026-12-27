import { env } from '../../config/env.ts';
import { spawn } from 'node:child_process';
import { getCamera as getCameraRow, listCameras as listCameraRows, updateCamera as updateCameraRow, markCameraStatus, getCameraRuntimeStatus as getCameraRuntimeStatusRow, type CameraRow } from '../store.ts';

export type { CameraRow };

export async function listCameras(): Promise<CameraRow[]> { return listCameraRows(); }
export async function getCamera(id: string): Promise<CameraRow | undefined> { return getCameraRow(id); }
export async function updateCamera(id: string, patch: Partial<Pick<CameraRow,'name'|'location'|'gate_id'|'source_type'|'source_url'|'enabled'>>) {
  return updateCameraRow(id, patch);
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
  const camera = await getCamera(cameraId);
  if (!camera) throw new Error('Camera not found');
  if (!camera.enabled) throw new Error('Camera is disabled');
  const type = (camera.source_type || '').toLowerCase();
  if (type === 'usb-browser' || type === 'usb') {
    // Browser captures frames via getUserMedia and posts them to /api/detections/analyze.
    await markCameraStatus(cameraId, 'Online', null);
    throw new Error('USB camera is browser-managed. Capture frames in the browser and send to /api/detections/analyze.');
  }
  if (!camera.source_url) {
    await markCameraStatus(cameraId, 'Offline', 'No source URL configured');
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
    await markCameraStatus(cameraId, 'Online', null);
    return { buffer, mimeType: 'image/jpeg', camera };
  } catch (e: any) {
    await markCameraStatus(cameraId, 'Error', e?.message || 'Failed to capture frame');
    throw e;
  }
}

export async function getCameraRuntimeStatus(cameraId: string) {
  return getCameraRuntimeStatusRow(cameraId);
}
