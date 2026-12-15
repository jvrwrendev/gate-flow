import { env, roboflowConfigIssues, SUPPORTED_VEHICLE_CLASSES } from '../../config/env.ts';
import type { DetectionBox, InferenceProvider, InferenceResult } from './types.ts';

function normalizeLabel(label: string): string {
  const raw = (label || '').trim();
  const lower = raw.toLowerCase();
  for (const c of SUPPORTED_VEHICLE_CLASSES) if (c.toLowerCase() === lower) return c;
  // common aliases
  if (lower === 'cars' || lower === 'car') return 'Car';
  if (lower === 'jeep' || lower === 'jeepney') return 'Jeepney';
  if (lower === 'motorbike' || lower === 'motorcycle') return 'Motorcycle';
  return raw || 'Unknown';
}

export class RoboflowHostedProvider implements InferenceProvider {
  name = 'roboflow';

  async detectImage(input: { imageBase64: string; mimeType?: string }): Promise<InferenceResult> {
    const issues = roboflowConfigIssues();
    const configError = issues.find(i => i.severity === 'error');
    if (configError) throw new Error(`Invalid Roboflow configuration: ${configError.message}`);
    const keyIssue = issues.find(i => i.field === 'ROBOFLOW_API_KEY');
    if (keyIssue) throw new Error(keyIssue.message);

    const modelPath = `${encodeURIComponent(env.roboflowModelId.trim())}/${encodeURIComponent(env.roboflowModelVersion.trim())}`;
    const params = new URLSearchParams({
      confidence: String(Math.round(env.confidenceThreshold * 100)),
      format: 'json',
    });
    const useQueryKey = env.roboflowApiKeyTransport === 'query' || env.roboflowApiKeyTransport === 'both';
    if (useQueryKey) params.set('api_key', env.roboflowApiKey);
    const url = `${env.roboflowInferenceUrl}/${modelPath}?${params.toString()}`;
    const headers: Record<string, string> = { 'Content-Type': 'application/x-www-form-urlencoded' };
    if (env.roboflowApiKeyTransport === 'header' || env.roboflowApiKeyTransport === 'both') {
      headers.Authorization = `Bearer ${env.roboflowApiKey}`;
    }
    // Roboflow hosted inference accepts base64 image payload.
    const body = input.imageBase64.replace(/^data:[^;]+;base64,/, '');

    const res = await fetch(url, {
      method: 'POST',
      headers,
      body,
    });

    const text = await res.text();
    let payload: any;
    try { payload = JSON.parse(text); } catch { throw new Error(`Roboflow returned non-JSON response (${res.status})`); }
    if (!res.ok) {
      const msg = payload?.error || payload?.message || text.slice(0, 200);
      if (res.status === 404) {
        throw new Error(`Roboflow inference failed (404): Roboflow model not found. Check ROBOFLOW_MODEL_ID and ROBOFLOW_MODEL_VERSION. Use the model/project ID and version from Roboflow's Hosted Inference API snippet, not the Universe URL or workspace/project path. Current values: ${env.roboflowModelId}/${env.roboflowModelVersion}. Roboflow response: ${msg}`);
      }
      if (res.status === 401) {
        throw new Error(`Roboflow inference failed (401): ROBOFLOW_API_KEY is unauthorized or not allowed for this project. Use a private key from the Roboflow workspace that owns/deployed the model. Roboflow response: ${msg}`);
      }
      if (res.status === 403) {
        throw new Error(`Roboflow inference failed (403): ROBOFLOW_API_KEY does not have access to this model. Roboflow response: ${msg}`);
      }
      throw new Error(`Roboflow inference failed (${res.status}): ${msg}`);
    }

    const boxes: DetectionBox[] = [];
    const predictions = Array.isArray(payload?.predictions) ? payload.predictions : [];

    for (const p of predictions) {
      // Object detection shape: {x,y,width,height,class,confidence} where x/y are center coords
      if (typeof p?.x === 'number' && typeof p?.y === 'number' && typeof p?.width === 'number' && typeof p?.height === 'number') {
        const cx = Number(p.x); const cy = Number(p.y); const w = Number(p.width); const h = Number(p.height);
        boxes.push({
          classLabel: normalizeLabel(String(p.class || p.class_name || 'Unknown')),
          confidence: Number(p.confidence ?? 0),
          x: Math.max(0, cx - w / 2),
          y: Math.max(0, cy - h / 2),
          width: Math.max(0, w),
          height: Math.max(0, h),
        });
        continue;
      }
      // Classification shape fallback: {class, confidence} or {top,...predictions}
      if (typeof p?.class === 'string' && typeof p?.confidence === 'number') {
        boxes.push({ classLabel: normalizeLabel(p.class), confidence: Number(p.confidence), x: 0, y: 0, width: 0, height: 0 });
      }
    }

    // Some classification responses: { top: "Car", confidence: 0.9, predictions: {Car:0.9,...}}
    if (boxes.length === 0 && typeof payload?.top === 'string') {
      boxes.push({ classLabel: normalizeLabel(payload.top), confidence: Number(payload.confidence ?? 0), x: 0, y: 0, width: 0, height: 0 });
    }

    return {
      provider: this.name,
      modelId: env.roboflowModelId,
      modelVersion: env.roboflowModelVersion,
      boxes,
      raw: payload,
    };
  }

  async health(): Promise<{ ok: boolean; detail: string }> {
    const issues = roboflowConfigIssues();
    if (issues.length) return { ok: false, detail: issues[0].message };
    return { ok: true, detail: `Configured for ${env.roboflowModelId}/${env.roboflowModelVersion} via ${env.roboflowInferenceUrl}` };
  }
}
