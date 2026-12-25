export type DetectionBoxRecord = {
  classLabel: string;
  confidence: number;
  x: number;
  y: number;
  width: number;
  height: number;
};

export type PlateBoxRecord = {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence: number;
  label: string;
};

export type PlateRecognitionRecord = {
  plateNumber: string | null;
  confidence: number | null;
  texts: string[];
  scores: number[];
  box: PlateBoxRecord | null;
  error?: string;
  success?: boolean;
};

export type PlateResult = {
  status: 'Processing' | 'Text Recognized' | 'Plate Detected' | 'No Plate Found' | 'Recognition Failed' | 'Plate Recognized' | 'No Plate Detected';
  plateNumber: string | null;
  confidence: number | null;
  boxes: PlateBoxRecord[];
  engine?: string;
  recognizedPlates?: PlateRecognitionRecord[];
  error?: string;
  // Compatibility/extended fields
  text?: string | null;
  detectionConfidence?: number | null;
  ocrConfidence?: number | null;
  croppedImage?: string | null;
};

export type CaptureDirection = 'ENTRY' | 'EXIT';

export type DetectionEventRecord = {
  id: string;
  timestamp: string;
  cameraId: string;
  cameraName: string;
  gateId: string | null;
  direction: CaptureDirection;
  provider: string;
  modelId: string;
  modelVersion: string;
  decision: string;
  reason: string;
  confidence: number | null;
  primaryClass: string | null;
  vehicleType: string | null;
  vehicleColor: string | null;
  plateNumber: string | null;
  plateDetectionConfidence: number | null;
  ocrConfidence: number | null;
  ocrStatus: string | null;
  snapshotPath: string | null;
  vehicleImagePath: string | null;
  plateImagePath: string | null;
  frameWidth: number | null;
  frameHeight: number | null;
  vehicleImageUrl: string | null;
  frameImageUrl: string | null;
  plateImageUrl: string | null;
  source: string;
  trackId: string | null;
  captureStatus: string | null;
  boxes: DetectionBoxRecord[];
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
  direction: CaptureDirection;
  plateNumber: string | null;
  ocrStatus: string | null;
  ocrConfidence: number | null;
  plateDetectionConfidence: number | null;
  vehicleType: string | null;
  vehicleColor: string | null;
  vehicleImageUrl: string | null;
  frameImageUrl: string | null;
  plateImageUrl: string | null;
  captureStatus: string | null;
};

export type TrackingSummary = {
  cameraId: string;
  trackId: string | null;
  action: 'created' | 'updated' | 'duplicate' | 'cooldown' | 'none';
  activeTracks: number;
  newCaptures: number;
};

export type AnalyzeDetectionResult = {
  success: true;
  model: string;
  modelVersion: string;
  provider: string;
  timestamp: string;
  cameraId: string;
  cameraName: string;
  direction: CaptureDirection;
  frameWidth: number;
  frameHeight: number;
  detections: Array<{
    class: string;
    confidence: number;
    boundingBox: { x: number; y: number; width: number; height: number };
  }>;
  totalDetections: number;
  plate: PlateResult;
  // Extended compatibility fields for clients expecting simplified OCR payloads.
  plateText?: string | null;
  detection?: {
    confidence: number | null;
    boundingBox: { x1: number; y1: number; x2: number; y2: number } | null;
  };
  ocr?: {
    text: string | null;
    confidence: number | null;
  };
  status?: string;
  event: DetectionEventRecord;
  capture: CaptureSummary | null;
  captures: CaptureSummary[];
  tracking: TrackingSummary;
  persistenceError?: string;
};
