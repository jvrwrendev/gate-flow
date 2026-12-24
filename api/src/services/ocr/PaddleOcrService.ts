import { spawn } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.ts';

export type PaddlePlateBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
  label?: string;
};

export type PaddleOcrRecognition = {
  success: boolean;
  plateNumber: string | null;
  confidence: number | null;
  texts: string[];
  scores: number[];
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

type PythonRun = {
  code: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  spawnError?: string;
};

const defaultScriptPath = join(dirname(fileURLToPath(import.meta.url)), 'paddle_ocr.py');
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

function scriptPath(): string {
  return env.paddleOcrScript ? resolve(env.paddleOcrScript) : defaultScriptPath;
}

function parseJsonFromOutput(stdout: string, stderr: string): any | null {
  const sources = [stdout, stderr].filter(Boolean);
  for (const source of sources) {
    const lines = source.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
    for (let i = lines.length - 1; i >= 0; i--) {
      const line = lines[i];
      if ((line.startsWith('{') && line.endsWith('}')) || (line.startsWith('[') && line.endsWith(']'))) {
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

function runPython(script: string, imagePath: string, args: string[]): Promise<PythonRun> {
  return new Promise((resolvePromise) => {
    const child = spawn(env.paddleOcrPython, [script, imagePath, ...args], {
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
    }, env.paddleOcrTimeoutMs);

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
    box,
    error,
  };
}

export async function recognizePlateWithPaddleOcr(input: {
  imageBuffer: Buffer;
  mimeType?: string;
  box?: PaddlePlateBox | null;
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

    const args: string[] = [];
    if (box && Number.isFinite(box.x) && Number.isFinite(box.y) && Number.isFinite(box.width) && Number.isFinite(box.height)) {
      args.push(
        '--crop',
        String(box.x),
        String(box.y),
        String(box.width),
        String(box.height),
        '--padding',
        String(env.paddleOcrCropPadding),
      );
    }

    const run = await runPython(scriptPath(), imagePath, args);
    if (run.spawnError) return failure(`PaddleOCR process failed: ${run.spawnError}`, box);
    if (run.timedOut) return failure(`PaddleOCR timed out after ${env.paddleOcrTimeoutMs}ms`, box);

    const parsed = parseJsonFromOutput(run.stdout, run.stderr);
    if (!parsed) {
      const detail = (run.stderr || run.stdout).trim().split(/\r?\n/).filter(Boolean).slice(-1)[0] || `exit code ${run.code}`;
      return failure(`PaddleOCR returned no JSON result (${detail})`, box);
    }
    if (parsed.success === false) {
      return failure(`PaddleOCR failed: ${parsed.error || 'unknown error'}`, box);
    }
    if (run.code !== 0 && !Array.isArray(parsed.texts)) {
      return failure(`PaddleOCR exited with code ${run.code}`, box);
    }

    return normalizeRecognition(parsed, box);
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
}): Promise<PaddleOcrBatchResult> {
  const imageBuffer = base64ToBuffer(input.imageBase64);
  const recognitions: PaddleOcrRecognition[] = [];
  const errors: string[] = [];

  for (const box of input.boxes) {
    const recognition = await recognizePlateWithPaddleOcr({ imageBuffer, mimeType: input.mimeType, box });
    recognitions.push(recognition);
    if (recognition.error) errors.push(recognition.error);
  }

  const best = recognitions
    .filter(recognition => recognition.plateNumber)
    .sort((a, b) => (b.confidence ?? 0) - (a.confidence ?? 0))[0] ?? null;

  return { recognitions, best, errors };
}
