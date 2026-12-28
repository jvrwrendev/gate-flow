import { spawn } from 'node:child_process';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.ts';
import { getSupabaseAdmin } from '../supabase.ts';
import type { DetectionBoxRecord, PlateBoxRecord } from './types.ts';

export type SaveCaptureImagesInput = {
  captureId: string;
  cameraId: string;
  timestamp: string;
  imageBase64: string;
  mimeType?: string;
  vehicleBox?: DetectionBoxRecord | null;
  plateBox?: PlateBoxRecord | null;
  plateFallbackBase64?: string | null;
  plateFallbackMimeType?: string | null;
};

export type SavedCaptureImages = {
  snapshotPath: string | null;
  vehicleImagePath: string | null;
  plateImagePath: string | null;
  vehicleColor: string | null;
  errors: string[];
};

const helperScript = join(dirname(fileURLToPath(import.meta.url)), 'capture_media.py');
const VALID_COLORS = new Set(['White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Brown', 'Other']);

function sanitizeSegment(value: string, fallback = 'unknown'): string {
  const cleaned = String(value || '').trim().replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^_+|_+$/g, '');
  return cleaned.slice(0, 80) || fallback;
}
function extensionForMime(mimeType?: string): string {
  const value = String(mimeType || '').toLowerCase();
  if (value.includes('png')) return 'png';
  if (value.includes('webp')) return 'webp';
  if (value.includes('bmp')) return 'bmp';
  return 'jpg';
}
function mimeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  if (ext === '.bmp') return 'image/bmp';
  return 'image/jpeg';
}
function decodeBase64Image(value: string): Buffer {
  const raw = String(value || '').replace(/^data:[^;]+;base64,/, '').trim();
  if (!raw) return Buffer.alloc(0);
  return Buffer.from(raw, 'base64');
}
function boxArg(box: { x: number; y: number; width: number; height: number } | null | undefined): string {
  if (!box || !(box.width > 0) || !(box.height > 0)) return '';
  const values = [box.x, box.y, box.width, box.height];
  if (!values.every((value) => Number.isFinite(value))) return '';
  return values.map((value) => String(Math.round(value * 100) / 100)).join(',');
}

function runMediaHelper(args: string[]): Promise<{ success: boolean; color?: string | null; vehicleCropped?: boolean; plateCropped?: boolean; error?: string }> {
  return new Promise((resolvePromise) => {
    const python = env.yoloPython || env.paddleOcrPython || 'python3';
    let stdout = '';
    let stderr = '';
    let settled = false;
    let child: any;
    try {
      child = spawn(python, [helperScript, ...args], { stdio: ['ignore', 'pipe', 'pipe'], env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
    } catch (error: any) {
      resolvePromise({ success: false, error: error?.message || 'Unable to launch media helper' });
      return;
    }
    const finish = (result: { success: boolean; color?: string | null; vehicleCropped?: boolean; plateCropped?: boolean; error?: string }) => {
      if (settled) return; settled = true; clearTimeout(timer); resolvePromise(result);
    };
    const timer = setTimeout(() => { try { child.kill('SIGKILL'); } catch { /* */ } finish({ success: false, error: 'Media helper timed out' }); }, Math.min(20000, Math.max(3000, env.yoloTimeoutMs)));
    child.stdout?.on('data', (chunk: any) => { stdout += String(chunk); if (stdout.length > 1_000_000) stdout = stdout.slice(-1_000_000); });
    child.stderr?.on('data', (chunk: any) => { stderr += String(chunk); if (stderr.length > 20_000) stderr = stderr.slice(-20_000); });
    child.on('error', (error: any) => finish({ success: false, error: `Media helper failed to start: ${error.message}` }));
    child.on('close', (code: number) => {
      const lines = `${stdout}\n${stderr}`.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!line.startsWith('{') || !line.endsWith('}')) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed && typeof parsed === 'object' && 'success' in parsed) { finish(parsed as any); return; }
        } catch { /* keep looking */ }
      }
      finish({ success: false, error: `Media helper returned no JSON result (exit ${code})` });
    });
  });
}

async function uploadObject(objectPath: string, buffer: Buffer, contentType: string): Promise<void> {
  const bucket = env.supabaseCaptureBucket;
  const { error } = await getSupabaseAdmin().storage.from(bucket).upload(objectPath, buffer, {
    contentType,
    upsert: true,
    cacheControl: '3600',
  });
  if (error) throw new Error(`Supabase Storage upload failed (${objectPath}): ${error.message}`);
}

export async function ensureCaptureStorage(): Promise<void> {
  // No local capture directory needed; images are stored in Supabase Storage.
}

export async function saveCaptureImages(input: SaveCaptureImagesInput): Promise<SavedCaptureImages> {
  const result: SavedCaptureImages = { snapshotPath: null, vehicleImagePath: null, plateImagePath: null, vehicleColor: null, errors: [] };
  const errors = result.errors;
  const tmpBase = join(tmpdir(), 'gateguard-captures');
  await mkdir(tmpBase, { recursive: true });
  const tempPaths: string[] = [];
  try {
    const frameBuffer = decodeBase64Image(input.imageBase64);
    if (frameBuffer.length === 0) { errors.push('No frame image data was provided'); return result; }

    const cameraSegment = sanitizeSegment(input.cameraId, 'camera');
    const captureSegment = sanitizeSegment(input.captureId, `capture-${Date.now()}`);
    const date = new Date(input.timestamp);
    const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const year = String(validDate.getUTCFullYear());
    const month = String(validDate.getUTCMonth() + 1).padStart(2, '0');
    const prefix = `${cameraSegment}/${year}/${month}`;
    const frameExt = extensionForMime(input.mimeType);
    const frameName = `${captureSegment}-frame.${frameExt}`;
    const vehicleName = `${captureSegment}-vehicle.jpg`;
    const plateName = `${captureSegment}-plate.jpg`;
    const framePath = join(tmpBase, frameName);
    const vehiclePath = join(tmpBase, vehicleName);
    const platePath = join(tmpBase, plateName);
    tempPaths.push(framePath, vehiclePath, platePath);
    await writeFile(framePath, frameBuffer);

    const helper = await runMediaHelper(['--input', framePath, '--vehicle-out', vehiclePath, '--plate-out', platePath, '--vehicle-box', boxArg(input.vehicleBox), '--plate-box', boxArg(input.plateBox)]);

    // Prepare local artifacts first; only upload after required images exist.
    let vehicleBuffer: Buffer | null = null;
    let plateBuffer: Buffer | null = null;
    if (helper.success) {
      if (helper.vehicleCropped) {
        const buf = await readFile(vehiclePath).catch(() => null);
        if (buf && buf.length > 0) vehicleBuffer = buf;
      }
      if (helper.plateCropped) {
        const buf = await readFile(platePath).catch(() => null);
        if (buf && buf.length > 0) plateBuffer = buf;
      }
      if (helper.color && VALID_COLORS.has(String(helper.color))) result.vehicleColor = String(helper.color);
    } else {
      errors.push(helper.error || 'Media helper failed');
    }

    if (!plateBuffer && input.plateFallbackBase64) {
      try {
        const fallback = decodeBase64Image(input.plateFallbackBase64);
        if (fallback.length > 0) plateBuffer = fallback;
      } catch (error: any) {
        errors.push(`Plate crop fallback failed: ${error?.message || 'unknown error'}`);
      }
    }

    if (!vehicleBuffer) vehicleBuffer = frameBuffer; // full-frame fallback for vehicle image
    if (!plateBuffer) {
      errors.push('Plate image is required but was not available.');
      return result;
    }

    const frameObject = `${prefix}/${frameName}`;
    const vehicleObject = `${prefix}/${vehicleName}`;
    const plateObject = `${prefix}/${plateName}`;

    await uploadObject(frameObject, frameBuffer, mimeForPath(framePath));
    result.snapshotPath = frameObject;
    result.vehicleImagePath = frameObject;

    await uploadObject(vehicleObject, vehicleBuffer, 'image/jpeg');
    result.vehicleImagePath = vehicleObject;

    await uploadObject(plateObject, plateBuffer, input.plateFallbackMimeType || 'image/jpeg');
    result.plateImagePath = plateObject;
  } catch (error: any) {
    errors.push(error?.message || 'Failed to save capture images');
    // Avoid partial DB references when uploads fail.
    result.snapshotPath = null;
    result.vehicleImagePath = null;
    result.plateImagePath = null;
  } finally {
    await Promise.all(tempPaths.map((p) => rm(p, { force: true }).catch(() => {})));
  }
  return result;
}

export async function readCaptureImage(objectPath: string | null | undefined): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!objectPath) return null;
  const bucket = env.supabaseCaptureBucket;
  const { data, error } = await getSupabaseAdmin().storage.from(bucket).download(objectPath);
  if (error || !data) return null;
  const arrayBuffer = await data.arrayBuffer();
  return { buffer: Buffer.from(arrayBuffer), mimeType: mimeForPath(objectPath) || data.type || 'image/jpeg' };
}

export async function deleteCaptureImages(paths: Array<string | null | undefined>): Promise<{ deleted: string[]; errors: string[] }> {
  const bucket = env.supabaseCaptureBucket;
  const unique = Array.from(new Set(paths.filter((p): p is string => typeof p === 'string' && p.trim().length > 0)));
  if (unique.length === 0) return { deleted: [], errors: [] };
  const { data, error } = await getSupabaseAdmin().storage.from(bucket).remove(unique);
  if (error) return { deleted: [], errors: [error.message] };
  const deleted = Array.isArray(data) ? data.map((d: any) => d?.name).filter((n: any) => typeof n === 'string') : [];
  // Supabase remove() may not return names in all cases; treat requested paths as deleted when no error.
  return { deleted: deleted.length ? deleted : unique, errors: [] };
}
