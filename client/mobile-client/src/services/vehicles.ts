import { api } from './api';
import { imageForUpload, imageUriToDataUrl } from './media';
import type { CreateVehiclePayload, Vehicle } from '@/src/types';

export type PlateRecognitionStatus =
  | 'Text Recognized'
  | 'Plate Detected'
  | 'No Plate Found'
  | 'Recognition Failed';

export type PlateRecognitionBox = {
  x: number;
  y: number;
  width: number;
  height: number;
  confidence?: number;
  label?: string;
};

export type PlateRecognitionResult = {
  success: boolean;
  recognized: boolean;
  status: PlateRecognitionStatus;
  plateNumber: string | null;
  confidence: number | null;
  detectionConfidence: number | null;
  box: PlateRecognitionBox | null;
  cropImage: string | null;
  message: string;
  error?: string;
};

type ApiVehicle = {
  id: string;
  ownerId: string;
  plateNumber: string;
  type: string;
  brand: string;
  model: string;
  color: string;
  photoUrl: string | null;
  status: string;
  submittedAt: string;
  reviewedAt: string | null;
  rejectionReason: string | null;
};

function mapStatus(status: string): Vehicle['status'] {
  switch (status) {
    case 'pending_approval':
      return 'PENDING_APPROVAL';
    case 'approved':
      return 'APPROVED';
    case 'rejected':
      return 'REJECTED';
    case 'suspended':
      return 'SUSPENDED';
    case 'pending_verification':
    default:
      return 'PENDING_VERIFICATION';
  }
}

function mapVehicle(row: ApiVehicle): Vehicle {
  return {
    id: row.id,
    ownerId: row.ownerId,
    plateNumber: row.plateNumber,
    type: row.type as Vehicle['type'],
    brand: row.brand,
    model: row.model,
    color: row.color,
    photoUrl: row.photoUrl ?? undefined,
    status: mapStatus(row.status),
    submittedAt: row.submittedAt,
    reviewedAt: row.reviewedAt ?? undefined,
    rejectionReason:
      row.rejectionReason ??
      (row.status === 'suspended' ? 'This vehicle has been suspended by an administrator.' : undefined),
  };
}

export async function recognizeVehiclePlate(
  photoUri: string,
  options: { scanMode?: boolean } = {}
): Promise<PlateRecognitionResult> {
  const imageBase64 = await imageUriToDataUrl(photoUri);
  return api.post<PlateRecognitionResult>('/api/vehicles/recognize-plate', {
    imageBase64,
    ...(options.scanMode ? { scanMode: true } : {}),
  });
}

/**
 * Validate a plate number as a complete Philippine-style reading (letters + digits).
 * Used before auto-capture so partial OCR results never close the scanner.
 */
export function normalizeCompletePlate(value: string | null | undefined): string | null {
  if (!value) return null;
  const compact = value.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (compact.length < 5 || compact.length > 8) return null;
  for (const letterLen of [3, 2]) {
    const digitLen = compact.length - letterLen;
    if (digitLen < 3 || digitLen > 5) continue;
    const letters = compact.slice(0, letterLen);
    const digits = compact.slice(letterLen);
    if (/^[A-Z]+$/.test(letters) && /^\d+$/.test(digits)) {
      return `${letters} ${digits}`;
    }
  }
  return null;
}

export async function listVehicles(_ownerId: string): Promise<Vehicle[]> {
  const res = await api.get<{ vehicles: ApiVehicle[] }>('/api/vehicles');
  return (res.vehicles || []).map(mapVehicle);
}

export async function getVehicle(id: string): Promise<Vehicle> {
  const res = await api.get<{ vehicle: ApiVehicle }>(`/api/vehicles/${encodeURIComponent(id)}`);
  return mapVehicle(res.vehicle);
}

export async function createVehicle(_ownerId: string, payload: CreateVehiclePayload): Promise<Vehicle> {
  const photo = await imageForUpload(payload.photoUrl);
  const res = await api.post<{ vehicle: ApiVehicle }>('/api/vehicles', {
    plateNumber: payload.plateNumber,
    type: payload.type,
    brand: payload.brand,
    model: payload.model,
    color: payload.color,
    ...(photo ? { photo } : {}),
  });
  return mapVehicle(res.vehicle);
}

export async function updateVehicle(id: string, _ownerId: string, payload: CreateVehiclePayload): Promise<Vehicle> {
  const photo = await imageForUpload(payload.photoUrl);
  const res = await api.put<{ vehicle: ApiVehicle }>(`/api/vehicles/${encodeURIComponent(id)}`, {
    plateNumber: payload.plateNumber,
    type: payload.type,
    brand: payload.brand,
    model: payload.model,
    color: payload.color,
    ...(photo ? { photo } : {}),
  });
  return mapVehicle(res.vehicle);
}
