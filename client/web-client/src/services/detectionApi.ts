import { api } from './api';

export type DetectionBox = { classLabel: string; confidence: number; x: number; y: number; width: number; height: number };
export type PlateBox = { x: number; y: number; width: number; height: number; confidence: number; label: string };
export type PlateResult = {
  status: 'Processing' | 'Text Recognized' | 'Plate Detected' | 'No Plate Found' | 'Recognition Failed' | 'Plate Recognized' | 'No Plate Detected';
  plateNumber: string | null;
  confidence: number | null;
  boxes: PlateBox[];
  error?: string;
  text?: string | null;
  detectionConfidence?: number | null;
  ocrConfidence?: number | null;
  croppedImage?: string | null;
  engine?: string;
};
export type DetectionEvent = {
  id: string;
  timestamp: string;
  cameraId: string;
  gateId: string | null;
  provider: string;
  modelId: string;
  modelVersion: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primaryClass: string | null;
  snapshotPath: string | null;
  boxes: DetectionBox[];
  plate?: PlateResult;
};

export type AnalyzeDetectionResponse = {
  success: boolean;
  model?: string;
  detections?: Array<{ class: string; confidence: number; boundingBox: { x: number; y: number; width: number; height: number } }>;
  totalDetections?: number;
  plate?: PlateResult;
  event?: DetectionEvent;
  sessionDetectionCount?: number;
  error?: string;
};

export type CameraRuntime = {
  id: string; name: string; location: string; gate_id: string; source_type: string; source_url: string; enabled: number;
  last_status: string; last_seen_at: string | null; last_error: string | null;
  runtime?: { camera_id: string; connected: number; last_frame_at: string | null; last_error: string | null; last_inference_at: string | null; updated_at: string } | null;
};

export type AiModelRow = { id: string; provider: string; model_id: string; version: string; workspace: string | null; status: string; supported_classes: string; created_at: string; updated_at: string };

export const detectionApi = {
  health: () => api.get<any>('/api/health'),
  models: () => api.get<{ models: AiModelRow[]; runtime: any }>('/api/models'),
  settings: () => api.get<any>('/api/settings/detection'),
  updateSettings: (body: any) => api.put<any>('/api/settings/detection', body),
  cameras: () => api.get<{ cameras: CameraRuntime[] }>('/api/cameras'),
  updateCamera: (cameraId: string, patch: Partial<Pick<CameraRuntime,'name'|'location'|'gate_id'|'source_type'|'source_url'|'enabled'>>) =>
    api.put<CameraRuntime>(`/api/cameras/${encodeURIComponent(cameraId)}`, patch),
  snapshotUrl: (cameraId: string, bust?: number) => `${api.baseUrl}/api/cameras/${encodeURIComponent(cameraId)}/snapshot?t=${bust ?? Date.now()}`,
  detectCamera: (cameraId: string) => api.post<AnalyzeDetectionResponse>(`/api/cameras/${encodeURIComponent(cameraId)}/detect`),
  detections: (params?: { limit?: number; cameraId?: string }) => {
    const q = new URLSearchParams();
    if (params?.limit) q.set('limit', String(params.limit));
    if (params?.cameraId) q.set('cameraId', params.cameraId);
    const qs = q.toString();
    return api.get<{ detections: DetectionEvent[]; totalDetections?: number }>(`/api/detections${qs ? `?${qs}` : ''}`);
  },
  analyze: (body: { cameraId: string; gateId?: string; imageBase64: string; mimeType?: string; source?: string; confidenceThreshold?: number }) =>
    api.post<AnalyzeDetectionResponse>('/api/detections/analyze', body),
  clearSession: () => api.post<{ success: boolean; totalDetections: number }>('/api/detections/clear'),
  gates: () => api.get<{ gates: any[] }>('/api/gates'),
  gateAction: (gateId: string, body: { action: 'OPEN' | 'CLOSE'; source?: string; actor?: string; vehicleAuthorized?: boolean; authorizationReason?: string; detectionEventId?: string }) =>
    api.post<any>(`/api/gates/${encodeURIComponent(gateId)}/action`, body),
};
