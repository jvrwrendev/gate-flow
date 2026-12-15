import type { SupportedVehicleClass } from '../../config/env.ts';

export interface DetectionBox {
  classLabel: SupportedVehicleClass | string;
  confidence: number; // 0-1
  x: number; // pixels
  y: number;
  width: number;
  height: number;
}

export interface InferenceResult {
  provider: string;
  modelId: string;
  modelVersion: string;
  boxes: DetectionBox[];
  raw: unknown;
}

export interface InferenceProvider {
  name: string;
  detectImage(input: { imageBase64: string; mimeType?: string }): Promise<InferenceResult>;
  health(): Promise<{ ok: boolean; detail: string }>;
}
