import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.ts';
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

export function captureStorageRoot(): string {
  return resolve(process.cwd(), env.captureStorageDir || './data/captures');
}

export function ensureCaptureStorage(): string {
  const root = captureStorageRoot();
  // Local development uses synchronous startup; mkdirSync keeps this safe before the server listens.
  try {
    fs.mkdirSync(root, { recursive: true });
  } catch {
    // The async write path also creates directories; ignore here if permissions are checked later.
  }
  return root;
}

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

function mimeForFile(filePath: string): string {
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

function toPosixRelative(root: string, absolutePath: string): string {
  return relative(root, absolutePath).split(sep).join('/');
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
    let child;
    try {
      child = spawn(python, [helperScript, ...args], {
        stdio: ['ignore', 'pipe', 'pipe'],
        env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
      });
    } catch (error: any) {
      resolvePromise({ success: false, error: error?.message || 'Unable to launch media helper' });
      return;
    }

    const finish = (result: { success: boolean; color?: string | null; vehicleCropped?: boolean; plateCropped?: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise(result);
    };
    const timer = setTimeout(() => {
      try { child.kill('SIGKILL'); } catch { /* already exited */ }
      finish({ success: false, error: 'Media helper timed out' });
    }, Math.min(20000, Math.max(3000, env.yoloTimeoutMs)));

    child.stdout?.on('data', (chunk) => { stdout += String(chunk); if (stdout.length > 1_000_000) stdout = stdout.slice(-1_000_000); });
    child.stderr?.on('data', (chunk) => { stderr += String(chunk); if (stderr.length > 20_000) stderr = stderr.slice(-20_000); });
    child.on('error', (error) => finish({ success: false, error: `Media helper failed to start: ${error.message}` }));
    child.on('close', (code) => {
      const lines = `${stdout}\n${stderr}`.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i];
        if (!line.startsWith('{') || !line.endsWith('}')) continue;
        try {
          const parsed = JSON.parse(line);
          if (parsed && typeof parsed === 'object' && 'success' in parsed) {
            finish(parsed as any);
            return;
          }
        } catch { /* keep looking for the helper JSON line */ }
      }
      finish({ success: false, error: `Media helper returned no JSON result (exit ${code})` });
    });
  });
}

export async function saveCaptureImages(input: SaveCaptureImagesInput): Promise<SavedCaptureImages> {
  const result: SavedCaptureImages = {
    snapshotPath: null,
    vehicleImagePath: null,
    plateImagePath: null,
    vehicleColor: null,
    errors: [],
  };
  const errors = result.errors;

  try {
    const frameBuffer = decodeBase64Image(input.imageBase64);
    if (frameBuffer.length === 0) {
      errors.push('No frame image data was provided');
      return result;
    }

    const root = captureStorageRoot();
    const cameraSegment = sanitizeSegment(input.cameraId, 'camera');
    const captureSegment = sanitizeSegment(input.captureId, `capture-${Date.now()}`);
    const date = new Date(input.timestamp);
    const validDate = Number.isNaN(date.getTime()) ? new Date() : date;
    const year = String(validDate.getUTCFullYear());
    const month = String(validDate.getUTCMonth() + 1).padStart(2, '0');
    const targetDir = join(root, cameraSegment, year, month);
    await mkdir(targetDir, { recursive: true });

    const frameExt = extensionForMime(input.mimeType);
    const framePath = join(targetDir, `${captureSegment}-frame.${frameExt}`);
    const vehiclePath = join(targetDir, `${captureSegment}-vehicle.jpg`);
    const platePath = join(targetDir, `${captureSegment}-plate.jpg`);

    await writeFile(framePath, frameBuffer);
    const frameRel = toPosixRelative(root, framePath);
    result.snapshotPath = frameRel;
    result.vehicleImagePath = frameRel;

    const helperArgs = [
      '--input', framePath,
      '--vehicle-out', vehiclePath,
      '--plate-out', platePath,
      '--vehicle-box', boxArg(input.vehicleBox),
      '--plate-box', boxArg(input.plateBox),
    ];
    const helper = await runMediaHelper(helperArgs);
    if (helper.success) {
      if (helper.vehicleCropped) {
        result.vehicleImagePath = toPosixRelative(root, vehiclePath);
      } else {
        // No vehicle box: the full analyzed frame is the vehicle image.
        try { await rm(vehiclePath, { force: true }); } catch { /* best effort */ }
      }
      if (helper.plateCropped) {
        result.plateImagePath = toPosixRelative(root, platePath);
      }
      if (helper.color && VALID_COLORS.has(String(helper.color))) {
        result.vehicleColor = String(helper.color);
      }
      if (!helper.plateCropped && !boxArg(input.plateBox)) {
        // No plate box: no plate image is expected, not an error.
      }
    } else {
      errors.push(helper.error || 'Media helper failed');
      try { await rm(vehiclePath, { force: true }); } catch { /* best effort */ }
      try { await rm(platePath, { force: true }); } catch { /* best effort */ }
    }

    // Fallback: save the existing PaddleOCR crop if our helper could not produce a plate crop.
    if (!result.plateImagePath && input.plateFallbackBase64) {
      try {
        const plateBuffer = decodeBase64Image(input.plateFallbackBase64);
        if (plateBuffer.length > 0) {
          await writeFile(platePath, plateBuffer);
          result.plateImagePath = toPosixRelative(root, platePath);
        }
      } catch (error: any) {
        errors.push(`Plate crop fallback failed: ${error?.message || 'unknown error'}`);
      }
    }
  } catch (error: any) {
    errors.push(error?.message || 'Failed to save capture images');
  }

  return result;
}

export function resolveStoredImagePath(relativePath: string | null | undefined): string | null {
  if (!relativePath) return null;
  const root = captureStorageRoot();
  const resolved = resolve(root, relativePath);
  const rootWithSep = root.endsWith(sep) ? root : root + sep;
  if (resolved !== root && !resolved.startsWith(rootWithSep)) return null;
  return resolved;
}

export async function readCaptureImage(relativePath: string | null | undefined): Promise<{ buffer: Buffer; mimeType: string } | null> {
  const absolutePath = resolveStoredImagePath(relativePath);
  if (!absolutePath) return null;
  try {
    const buffer = await readFile(absolutePath);
    return { buffer, mimeType: mimeForFile(absolutePath) };
  } catch {
    return null;
  }
}
