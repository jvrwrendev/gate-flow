import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { env } from '../../config/env.ts';
import { PythonJsonWorker } from '../python/PythonJsonWorker.ts';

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

const defaultScriptPath = join(dirname(fileURLToPath(import.meta.url)), 'yolo_plate_detect.py');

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

let worker: { instance: PythonJsonWorker; modelPath: string } | null = null;

function getWorker(modelPath: string): PythonJsonWorker {
  if (worker && worker.modelPath === modelPath) return worker.instance;
  if (worker) worker.instance.close();
  const instance = new PythonJsonWorker(
    'YOLO11',
    env.yoloPython,
    defaultScriptPath,
    ['--server', modelPath],
    env.yoloTimeoutMs,
  );
  worker = { instance, modelPath };
  return instance;
}

export function warmYolo11PlateDetector(): void {
  try {
    getWorker(resolveModelPath()).warm();
  } catch (error) {
    console.warn('[plate-recognition] unable to prewarm YOLO11:', error);
  }
}

export function shutdownYolo11PlateDetector(): void {
  if (!worker) return;
  worker.instance.close();
  worker = null;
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

    const parsed = await getWorker(modelPath).run(
      { imagePath, confidence },
      env.yoloTimeoutMs,
    );
    if (!parsed || parsed.success === false) {
      return {
        success: false,
        detections: [],
        modelPath,
        imageWidth: 0,
        imageHeight: 0,
        error: String(parsed?.error || 'YOLO11 detection failed'),
      };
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
