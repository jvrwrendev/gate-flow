import { env } from '../../config/env.ts';
import { getSetting } from '../store.ts';
import { listCameras, captureCameraFrame } from './CameraFrameService.ts';
import { detectFromImage } from '../detection/VehicleDetectionService.ts';

const timers = new Map<string, NodeJS.Timeout>();
const inFlight = new Set<string>();
let running = false;

async function tickCamera(cameraId: string) {
  // Camera streams can be slower than the poll interval; never overlap analyses for one camera.
  if (inFlight.has(cameraId)) return;
  inFlight.add(cameraId);
  try {
    const { buffer, mimeType, camera } = await captureCameraFrame(cameraId);
    await detectFromImage({
      cameraId: camera.id,
      cameraName: camera.name,
      gateId: camera.gate_id,
      imageBase64: buffer.toString('base64'),
      mimeType,
      source: 'camera',
    });
  } catch (e) {
    // captureCameraFrame already records status; avoid crashing loop
    console.warn(`[poll:${cameraId}]`, (e as any)?.message || e);
  } finally {
    inFlight.delete(cameraId);
  }
}

export async function startCameraPolling() {
  if (running) return;
  running = true;
  const settings = await getSetting<any>('detection', { frameSampleMs: env.cameraFrameSampleMs });
  const interval = Math.max(1000, Number((settings as any).frameSampleMs || env.cameraFrameSampleMs));
  const cams = (await listCameras()).filter((c) => {
    const t = (c.source_type || '').toLowerCase();
    if (t === 'usb-browser' || t === 'usb') return false; // browser-captured
    return c.enabled && Boolean(c.source_url);
  });
  for (const cam of cams) {
    if (timers.has(cam.id)) continue;
    // stagger starts
    const delay = 500 + timers.size * 750;
    setTimeout(() => {
      tickCamera(cam.id);
      const t = setInterval(() => tickCamera(cam.id), interval);
      timers.set(cam.id, t);
    }, delay);
  }
  console.log(`[gateguard-api] camera polling active for ${cams.length} configured camera(s), interval=${interval}ms`);
}

export function stopCameraPolling() {
  for (const t of timers.values()) clearInterval(t);
  timers.clear();
  running = false;
}
