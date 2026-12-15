import type { InferenceProvider, InferenceResult } from './types.ts';

export class LocalYoloProvider implements InferenceProvider {
  name = 'local_yolo';
  async detectImage(_input: { imageBase64: string; mimeType?: string }): Promise<InferenceResult> {
    throw new Error('Local YOLO provider is not configured. Set AI_PROVIDER=roboflow or implement a local YOLO runtime adapter.');
  }
  async health(): Promise<{ ok: boolean; detail: string }> {
    return { ok: false, detail: 'Local YOLO provider selected but no local runtime is configured.' };
  }
}
