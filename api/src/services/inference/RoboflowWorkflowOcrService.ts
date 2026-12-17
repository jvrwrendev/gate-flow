import { env, roboflowConfigIssues } from '../../config/env.ts';

export type PlateBox = { x: number; y: number; width: number; height: number; confidence: number; label: string };
export type PlateOcrResult = {
  status: 'Text Recognized' | 'Plate Detected' | 'No Plate Found' | 'Recognition Failed';
  plateNumber: string | null;
  confidence: number | null;
  boxes: PlateBox[];
  rawTextValues: string[];
  error?: string;
};

function asText(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (value && typeof value === 'object') {
    const v = value as any;
    for (const key of ['text', 'plate_number', 'plateNumber', 'parsed_output', 'value', 'result']) {
      if (typeof v[key] === 'string' && v[key].trim()) return v[key].trim();
    }
  }
  return '';
}

function normalizePlate(text: string): string | null {
  const cleaned = text.trim();
  if (!cleaned) return null;
  if (/^unreadable$/i.test(cleaned)) return null;
  return cleaned;
}

function mapPlateBoxes(payload: any): PlateBox[] {
  const preds = Array.isArray(payload?.predictions?.predictions) ? payload.predictions.predictions : [];
  return preds
    .filter((p: any) => typeof p?.x === 'number' && typeof p?.y === 'number' && typeof p?.width === 'number' && typeof p?.height === 'number')
    .map((p: any) => {
      const cx = Number(p.x); const cy = Number(p.y); const w = Number(p.width); const h = Number(p.height);
      return {
        label: String(p.class || p.class_name || 'License_Plate'),
        confidence: Number(p.confidence ?? 0),
        x: Math.max(0, cx - w / 2),
        y: Math.max(0, cy - h / 2),
        width: Math.max(0, w),
        height: Math.max(0, h),
      } as PlateBox;
    });
}

export async function recognizePlateFromImage(input: { imageBase64: string; mimeType?: string }): Promise<PlateOcrResult> {
  if (!env.roboflowLprEnabled) {
    return { status: 'No Plate Found', plateNumber: null, confidence: null, boxes: [], rawTextValues: [], error: 'LPR workflow disabled' };
  }

  const issues = roboflowConfigIssues();
  const errorIssue = issues.find(i => i.severity === 'error');
  if (errorIssue) throw new Error(`Invalid Roboflow configuration: ${errorIssue.message}`);
  const keyIssue = issues.find(i => i.field === 'ROBOFLOW_API_KEY' && i.severity === 'warning');
  if (keyIssue) throw new Error(keyIssue.message);

  const endpoint = `${env.roboflowApiUrl}/${encodeURIComponent(env.roboflowWorkspace)}/workflows/${encodeURIComponent(env.roboflowWorkflowId)}`;
  const imageBase64 = input.imageBase64.replace(/^data:[^;]+;base64,/, '');
  const body = JSON.stringify({
    inputs: {
      image: { type: 'base64', value: imageBase64 },
    },
  });

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.lprTimeoutMs);
  let res: Response;
  try {
    res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${env.roboflowApiKey}`,
      },
      body,
      signal: controller.signal,
    });
  } catch (e: any) {
    const msg = e?.name === 'AbortError' ? `OCR workflow timed out after ${env.lprTimeoutMs}ms` : (e?.message || 'OCR workflow request failed');
    throw new Error(`Roboflow OCR workflow network error: ${msg}`);
  } finally {
    clearTimeout(timeout);
  }

  const text = await res.text();
  let payload: any;
  try { payload = JSON.parse(text); } catch { throw new Error(`Roboflow OCR workflow returned non-JSON response (${res.status})`); }
  if (!res.ok) {
    const msg = payload?.error || payload?.message || text.slice(0, 200);
    if (res.status === 401) throw new Error(`Roboflow OCR workflow failed (401): unauthorized API key. Roboflow: ${msg}`);
    if (res.status === 403) throw new Error(`Roboflow OCR workflow failed (403): API key has no access to workflow. Roboflow: ${msg}`);
    if (res.status === 404) throw new Error(`Roboflow OCR workflow failed (404): workflow not found. Check ROBOFLOW_WORKSPACE/ROBOFLOW_WORKFLOW_ID. Roboflow: ${msg}`);
    if (res.status === 429) throw new Error(`Roboflow OCR workflow failed (429): rate limit reached. Roboflow: ${msg}`);
    throw new Error(`Roboflow OCR workflow failed (${res.status}): ${msg}`);
  }

  const output = Array.isArray(payload?.outputs) ? payload.outputs[0] : payload?.output ?? payload;
  const boxes = mapPlateBoxes(output);
  const rawPlateNumbers = Array.isArray(output?.plate_numbers) ? output.plate_numbers : [];
  const rawTextValues = rawPlateNumbers.map(asText).filter(Boolean);
  const normalized = rawPlateNumbers.map(asText).map(normalizePlate);
  // Match OCR texts to detections by order (workflow crops are produced per detection).
  const paired = boxes.map((box, i) => ({ box, text: normalized[i] ?? null, raw: rawTextValues[i] ?? '' }));
  // If workflow returned texts but no boxes, still expose texts.
  if (paired.length === 0) {
    for (let i = 0; i < normalized.length; i++) {
      if (normalized[i]) paired.push({ box: { x: 0, y: 0, width: 0, height: 0, confidence: 0, label: 'License_Plate' }, text: normalized[i], raw: rawTextValues[i] ?? '' });
    }
  }

  const recognized = paired.find(p => p.text);
  const hasDetectedPlate = boxes.length > 0 || rawPlateNumbers.length > 0;
  const status: PlateOcrResult['status'] = recognized
    ? 'Text Recognized'
    : hasDetectedPlate
      ? 'Plate Detected'
      : 'No Plate Found';

  return {
    status,
    plateNumber: recognized?.text ?? null,
    confidence: recognized?.box.confidence ?? (boxes[0]?.confidence ?? null),
    boxes,
    rawTextValues,
  };
}
