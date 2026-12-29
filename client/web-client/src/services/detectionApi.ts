import { api } from './api';

export type DetectionBox = { classLabel: string; confidence: number; x: number; y: number; width: number; height: number };
export type PlateBox = { x: number; y: number; width: number; height: number; confidence: number; label: string };
export type PlateRecognition = {
  plateNumber: string | null;
  confidence: number | null;
  texts: string[];
  scores: number[];
  box: PlateBox | null;
  success?: boolean;
  error?: string;
};
export type PlateResult = {
  status: 'Processing' | 'Text Recognized' | 'Plate Detected' | 'No Plate Found' | 'Recognition Failed' | 'Plate Recognized' | 'No Plate Detected';
  plateNumber: string | null;
  confidence: number | null;
  boxes: PlateBox[];
  error?: string;
  engine?: string;
  recognizedPlates?: PlateRecognition[];
  text?: string | null;
  detectionConfidence?: number | null;
  ocrConfidence?: number | null;
  croppedImage?: string | null;
};
export type DetectionEvent = {
  id: string;
  timestamp: string;
  cameraId: string;
  cameraName?: string;
  gateId: string | null;
  direction?: 'ENTRY' | 'EXIT';
  provider: string;
  modelId: string;
  modelVersion: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primaryClass: string | null;
  vehicleType?: string | null;
  vehicleColor?: string | null;
  plateNumber?: string | null;
  plateDetectionConfidence?: number | null;
  ocrConfidence?: number | null;
  ocrStatus?: string | null;
  source?: string;
  trackId?: string | null;
  captureStatus?: string | null;
  snapshotPath: string | null;
  vehicleImagePath?: string | null;
  plateImagePath?: string | null;
  frameWidth?: number | null;
  frameHeight?: number | null;
  vehicleImageUrl?: string | null;
  frameImageUrl?: string | null;
  plateImageUrl?: string | null;
  boxes: DetectionBox[];
  plate?: PlateResult;
};

export type CaptureSummary = {
  id: string;
  trackId: string | null;
  isNew: boolean;
  updated: boolean;
  persisted: boolean;
  timestamp: string;
  cameraId: string;
  cameraName: string;
  direction: 'ENTRY' | 'EXIT';
  plateNumber: string | null;
  ocrStatus: string | null;
  ocrConfidence: number | null;
  plateDetectionConfidence: number | null;
  vehicleType: string | null;
  vehicleColor: string | null;
  vehicleImageUrl: string | null;
  frameImageUrl: string | null;
  plateImageUrl: string | null;
  captureStatus?: string | null;
};

export type TrackingSummary = {
  cameraId: string;
  trackId: string | null;
  action: 'created' | 'updated' | 'duplicate' | 'cooldown' | 'none';
  activeTracks: number;
  newCaptures: number;
};

export type AnalyzeDetectionResponse = {
  success: boolean;
  model?: string;
  detections?: Array<{ class: string; confidence: number; boundingBox: { x: number; y: number; width: number; height: number } }>;
  totalDetections?: number;
  plate?: PlateResult;
  plateText?: string | null;
  event?: DetectionEvent;
  capture?: CaptureSummary | null;
  captures?: CaptureSummary[];
  tracking?: TrackingSummary;
  frameWidth?: number;
  frameHeight?: number;
  persistenceError?: string;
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
  detection: (id: string) => api.get<DetectionEvent>(`/api/detections/${encodeURIComponent(id)}`),
  imageUrl: (id: string, kind: 'frame' | 'vehicle' | 'plate' = 'frame') => `${api.baseUrl}/api/detections/${encodeURIComponent(id)}/image/${kind}`,
  imageBlob: (path: string) => api.getBlob(path),
  analyze: (body: {
    cameraId: string;
    cameraName?: string;
    gateId?: string;
    direction?: 'ENTRY' | 'EXIT';
    imageBase64: string;
    mimeType?: string;
    source?: string;
    confidenceThreshold?: number;
    imageWidth?: number;
    imageHeight?: number;
  }) => api.post<AnalyzeDetectionResponse>('/api/detections/analyze', body),
  clearSession: () => api.post<{ success: boolean; totalDetections: number; runtimeCleared?: boolean }>('/api/detections/clear'),
  deleteDetections: (ids: string[]) => api.post<{ success: boolean; deletedIds: string[]; deletedCount: number; storageErrors?: string[]; totalDetections: number }>('/api/detections/delete', { ids }),
  deleteAllDetections: () => api.post<{ success: boolean; deletedCount: number; storageErrors?: string[]; totalDetections: number }>('/api/detections/delete-all', {}),
  gates: () => api.get<{ gates: any[] }>('/api/gates'),
  gateDetails: (gateId: string) => api.get<{ gate: any; events: any[] }>(`/api/gates/${encodeURIComponent(gateId)}`),
  gateAction: (gateId: string, body: { action: 'OPEN' | 'CLOSE'; source?: string; actor?: string; vehicleAuthorized?: boolean; authorizationReason?: string; detectionEventId?: string }) =>
    api.post<any>(`/api/gates/${encodeURIComponent(gateId)}/action`, body),
};

export function directionForCamera(camera: { id?: string; name?: string } | undefined, fallback: 'ENTRY' | 'EXIT' = 'ENTRY'): 'ENTRY' | 'EXIT' {
  if (!camera) return fallback;
  if (/\bentrance\b|\bentry\b|\binbound\b/i.test(camera.name || '')) return 'ENTRY';
  if (/\bexit\b|\begress\b|\boutbound\b/i.test(camera.name || '')) return 'EXIT';
  return fallback;
}
