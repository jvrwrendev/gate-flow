import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.ts';
import { PythonJsonWorker } from '../python/PythonJsonWorker.ts';

export type PaddlePlateBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
  label?: string;
};

export type PaddleOcrItem = {
  text: string;
  score: number;
  box: { x: number; y: number; width: number; height: number } | null;
};

export type PaddleOcrRecognition = {
  success: boolean;
  plateNumber: string | null;
  confidence: number | null;
  texts: string[];
  scores: number[];
  items: PaddleOcrItem[];
  box: PaddlePlateBox | null;
  cropBase64?: string | null;
  cropMimeType?: string | null;
  error?: string;
};

export type PaddleOcrBatchResult = {
  recognitions: PaddleOcrRecognition[];
  best: PaddleOcrRecognition | null;
  errors: string[];
};

const defaultScriptPath = join(dirname(fileURLToPath(import.meta.url)), 'paddle_ocr.py');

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

function scriptPath(): string {
  return env.paddleOcrScript ? resolve(env.paddleOcrScript) : defaultScriptPath;
}

let worker: { instance: PythonJsonWorker; script: string } | null = null;

function getWorker(): PythonJsonWorker {
  const script = scriptPath();
  if (worker && worker.script === script) return worker.instance;
  if (worker) worker.instance.close();
  const instance = new PythonJsonWorker(
    'PaddleOCR',
    env.paddleOcrPython,
    script,
    ['--server'],
    env.paddleOcrTimeoutMs,
  );
  worker = { instance, script };
  return instance;
}

export function warmPaddleOcr(): void {
  try {
    getWorker().warm();
  } catch (error) {
    console.warn('[plate-recognition] unable to prewarm PaddleOCR:', error);
  }
}

export function shutdownPaddleOcr(): void {
  if (!worker) return;
  worker.instance.close();
  worker = null;
}

function parseItems(parsed: any): PaddleOcrItem[] {
  if (!Array.isArray(parsed?.items)) return [];
  return parsed.items
    .map((item: any): PaddleOcrItem | null => {
      const text = String(item?.text ?? '').trim();
      if (!text) return null;
      const score = Number.isFinite(Number(item?.score)) ? clamp01(Number(item.score)) : 0;
      const rawBox = item?.box;
      const box = rawBox && typeof rawBox === 'object'
        ? {
          x: Number(rawBox.x) || 0,
          y: Number(rawBox.y) || 0,
          width: Math.max(0, Number(rawBox.width) || 0),
          height: Math.max(0, Number(rawBox.height) || 0),
        }
        : null;
      return { text, score, box };
    })
    .filter((item: PaddleOcrItem | null): item is PaddleOcrItem => Boolean(item));
}

function normalizeRecognition(parsed: any, box: PaddlePlateBox | null): PaddleOcrRecognition {
  const texts: string[] = Array.isArray(parsed?.texts)
    ? (parsed.texts as unknown[]).map((text: unknown) => String(text ?? '').trim()).filter(Boolean)
    : [];
  const scores: number[] = Array.isArray(parsed?.scores)
    ? (parsed.scores as unknown[]).map((score: unknown) => {
      const number = Number(score);
      return Number.isFinite(number) ? clamp01(number) : 0;
    })
    : [];
  const items = parseItems(parsed);

  const pairs: Array<{ text: string; confidence: number }> = texts
    .map((text: string, index: number) => ({ text, confidence: scores[index] ?? 0 }))
    .filter((pair: { text: string; confidence: number }) => pair.text && !/^unreadable$/i.test(pair.text))
    .sort((a: { text: string; confidence: number }, b: { text: string; confidence: number }) => b.confidence - a.confidence);

  const best = pairs[0] || null;
  const cropBase64 = typeof parsed?.crop?.cropBase64 === 'string' && parsed.crop.cropBase64 ? parsed.crop.cropBase64 : null;
  const cropMimeType = typeof parsed?.crop?.cropMimeType === 'string' && parsed.crop.cropMimeType ? parsed.crop.cropMimeType : null;
  return {
    success: true,
    plateNumber: best?.text ?? null,
    confidence: best ? clamp01(best.confidence) : null,
    texts,
    scores,
    items,
    box,
    cropBase64,
    cropMimeType,
  };
}

function failure(error: string, box: PaddlePlateBox | null): PaddleOcrRecognition {
  return {
    success: false,
    plateNumber: null,
    confidence: null,
    texts: [],
    scores: [],
    items: [],
    box,
    error,
  };
}

export async function recognizePlateWithPaddleOcr(input: {
  imageBuffer: Buffer;
  mimeType?: string;
  box?: PaddlePlateBox | null;
  /** Return the cropped plate preview. Disable for lightweight live-scanning frames. */
  includeCrop?: boolean;
}): Promise<PaddleOcrRecognition> {
  const box = input.box ?? null;
  if (!Buffer.isBuffer(input.imageBuffer) || input.imageBuffer.length === 0) {
    return failure('No image buffer was provided to PaddleOCR', box);
  }

  let tempDir: string | null = null;
  try {
    tempDir = await mkdtemp(join(tmpdir(), 'gateguard-paddle-'));
    const ext = extname(`plate${extensionForMime(input.mimeType)}`);
    const imagePath = join(tempDir, `plate${ext}`);
    await writeFile(imagePath, input.imageBuffer);

    const payload: Record<string, unknown> = {
      imagePath,
      padding: env.paddleOcrCropPadding,
    };
    if (box && Number.isFinite(box.x) && Number.isFinite(box.y) && Number.isFinite(box.width) && Number.isFinite(box.height)) {
      payload.box = [box.x, box.y, box.width, box.height];
    }

    const parsed = await getWorker().run(payload, env.paddleOcrTimeoutMs);
    if (!parsed) return failure('PaddleOCR returned no JSON result', box);
    if (parsed.success === false) {
      return failure(`PaddleOCR failed: ${parsed.error || 'unknown error'}`, box);
    }

    const recognition = normalizeRecognition(parsed, box);
    if (input.includeCrop === false) {
      recognition.cropBase64 = null;
      recognition.cropMimeType = null;
    }
    return recognition;
  } catch (error: any) {
    return failure(`PaddleOCR error: ${error?.message || 'unknown error'}`, box);
  } finally {
    if (tempDir) {
      try { await rm(tempDir, { recursive: true, force: true }); } catch { /* best effort cleanup */ }
    }
  }
}

export async function recognizePlatesWithPaddleOcr(input: {
  imageBase64: string;
  mimeType?: string;
  boxes: PaddlePlateBox[];
  includeCrop?: boolean;
}): Promise<PaddleOcrBatchResult> {
  const imageBuffer = base64ToBuffer(input.imageBase64);
  const recognitions: PaddleOcrRecognition[] = [];
  const errors: string[] = [];

  for (const box of input.boxes) {
    const recognition = await recognizePlateWithPaddleOcr({
      imageBuffer,
      mimeType: input.mimeType,
      box,
      includeCrop: input.includeCrop,
    });
    recognitions.push(recognition);
    if (recognition.error) errors.push(recognition.error);
  }

  const best = recognitions
    .filter(recognition => recognition.plateNumber)
    .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0] ?? null;

  return { recognitions, best, errors };
}
