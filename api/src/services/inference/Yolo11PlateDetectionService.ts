import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.ts';

export type YoloPlateDetection = {
  x: number;
  y: number;
  width: number;
  height: number;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  confidence: number;
  label: string;
  classId?: number;
};

export type YoloPlateDetectionResult = {
  success: boolean;
  detections: YoloPlateDetection[];
  modelPath: string;
  imageWidth: number;
  imageHeight: number;
  error?: string;
};

type PythonRun = {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnError?: string;
};

const defaultScriptPath = join(dirname(fileURLToPath(import.meta.url)), 'yolo_plate_detect.py');
const MAX_OUTPUT_CHARS = 1_000_000;

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}

function base64ToBuffer(value: string): Buffer {
  return Buffer.from(String(value || '').replace(/^data:[^;]+;base64,/, ''), 'base64');
}

function extensionForMime(mimeType?: string): string {
  const value = String(mimeType || '').toLowerCase();
  if (value.includes('png')) return '.png';
  if (value.includes('webp')) return '.webp';
  if (value.includes('bmp')) return '.bmp';
  return '.jpg';
}

function resolveModelPath(): string {
  const configured = env.yoloModelPath || './best.pt';
  return resolve(process.cwd(), configured);
}

function parseJsonFromOutput(stdout: string, stderr: string): any | null {
  const sources = [stdout, stderr].filter(Boolean);
  for (const source of sources) {
    const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if (line.startsWith('{') && line.endsWith('}')) {
        try {
          const parsed = JSON.parse(line);
          if (parsed && typeof parsed === 'object' && 'success' in parsed) return parsed;
        } catch { /* keep scanning */ }
      }
    }
  }
  for (const source of sources) {
    const start = source.indexOf('{');
    const end = source.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const parsed = JSON.parse(source.slice(start, end + 1));
        if (parsed && typeof parsed === 'object' && 'success' in parsed) return parsed;
      } catch { /* keep scanning */ }
    }
  }
  return null;
}

function runPython(args: string[]): Promise<PythonRun> {
  return new Promise((resolvePromise) => {
    const child = spawn(env.yoloPython, [defaultScriptPath, ...args], {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONIOENCODING: 'utf-8' },
    });

    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;

    const append = (target: 'stdout' | 'stderr', chunk: unknown) => {
      const text = String(chunk ?? '');
      if (target === 'stdout') {
        if (stdout.length < MAX_OUTPUT_CHARS) stdout += text.slice(0, MAX_OUTPUT_CHARS - stdout.length);
      } else if (stderr.length < MAX_OUTPUT_CHARS) {
        stderr += text.slice(0, MAX_OUTPUT_CHARS - stderr.length);
      }
    };

    const timer = setTimeout(() => {
      timedOut = true;
      try { child.kill('SIGKILL'); } catch { /* already exited */ }
    }, env.yoloTimeoutMs);

    child.stdout.on('data', chunk => append('stdout', chunk));
    child.stderr.on('data', chunk => append('stderr', chunk));
    child.on('error', (error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ code: null, stdout, stderr, timedOut, spawnError: error.message });
    });
    child.on('close', (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolvePromise({ code, stdout, stderr, timedOut });
    });
  });
}

export async function detectLicensePlatesWithYolo11(input: {
  imageBase64: string;
  mimeType?: string;
  confidenceThreshold?: number;
}): Promise<YoloPlateDetectionResult> {
  const modelPath = resolveModelPath();
  const imageBuffer = base64ToBuffer(input.imageBase64);
  if (imageBuffer.length === 0) {
    return { success: false, detections: [], modelPath, imageWidth: 0, imageHeight: 0, error: 'No image buffer was provided to YOLO11 plate detector' };
  }

  const confidence = clamp01(typeof input.confidenceThreshold === 'number' ? input.confidenceThreshold : env.confidenceThreshold);
  let tempDir: string | null = null;
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'gateguard-yolo-'));
    const imagePath = join(tempDir, `frame${extensionForMime(input.mimeType)}`);
    await writeFile(imagePath, imageBuffer);

    const run = await runPython([imagePath, modelPath, String(confidence)]);
    if (run.spawnError) return { success: false, detections: [], modelPath, imageWidth: 0, imageHeight: 0, error: `YOLO11 process failed: ${run.spawnError}` };
    if (run.timedOut) return { success: false, detections: [], modelPath, imageWidth: 0, imageHeight: 0, error: `YOLO11 timed out after ${env.yoloTimeoutMs}ms` };

    const parsed = parseJsonFromOutput(run.stdout, run.stderr);
    if (!parsed) {
      const detail = (run.stderr || run.stdout).trim().split(/\r?\n/).filter(Boolean).slice(-1)[0] || `exit code ${run.code}`;
      return { success: false, detections: [], modelPath, imageWidth: 0, imageHeight: 0, error: `YOLO11 returned no JSON result (${detail})` };
    }
    if (parsed.success === false) {
      return { success: false, detections: [], modelPath, imageWidth: 0, imageHeight: 0, error: String(parsed.error || 'YOLO11 detection failed') };
    }

    const detections: YoloPlateDetection[] = Array.isArray(parsed.detections)
      ? parsed.detections.map((d: any) => {
        const x = Number(d?.x ?? 0);
        const y = Number(d?.y ?? 0);
        const width = Math.max(0, Number(d?.width ?? 0));
        const height = Math.max(0, Number(d?.height ?? 0));
        return {
          x,
          y,
          width,
          height,
          x1: Number(d?.x1 ?? x),
          y1: Number(d?.y1 ?? y),
          x2: Number(d?.x2 ?? x + width),
          y2: Number(d?.y2 ?? y + height),
          confidence: clamp01(Number(d?.confidence ?? 0)),
          label: String(d?.label || 'license_plate'),
          classId: typeof d?.classId === 'number' ? d.classId : undefined,
        };
      }).filter((d: YoloPlateDetection) => d.width > 0 && d.height > 0)
      : [];

    return {
      success: true,
      detections,
      modelPath: String(parsed.modelPath || modelPath),
      imageWidth: Number(parsed.imageWidth || 0),
      imageHeight: Number(parsed.imageHeight || 0),
    };
  } catch (error: any) {
    return { success: false, detections: [], modelPath, imageWidth: 0, imageHeight: 0, error: error?.message || 'YOLO11 detection failed' };
  } finally {
    if (tempDir) {
      try { await rm(tempDir, { recursive: true, force: true }); } catch { /* best effort cleanup */ }
    }
  }
}
