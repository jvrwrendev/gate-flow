import { api } from './api';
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

async function imageUriToDataUrl(uri: string): Promise<string> {
  if (/^data:image\/(jpeg|jpg|png|webp|bmp);base64,/i.test(uri)) return uri;

  let base64 = '';
  let detectedMime = '';
  if (uri.startsWith('data:')) {
    const comma = uri.indexOf(',');
    base64 = comma >= 0 ? uri.slice(comma + 1) : '';
    const header = comma >= 0 ? uri.slice(5, comma) : '';
    detectedMime = header.split(';')[0].toLowerCase();
  } else {
    const response = await fetch(uri);
    if (!response.ok) throw new Error('Unable to read the selected photo.');
    const blob = await response.blob();
    detectedMime = (blob.type || '').toLowerCase();
    const result = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read the selected photo.'));
      reader.readAsDataURL(blob);
    });
    const comma = result.indexOf(',');
    base64 = comma >= 0 ? result.slice(comma + 1) : result;
    if (!detectedMime.startsWith('image/')) {
      const resultHeader = /^data:([^;,]+)/i.exec(result)?.[1];
      if (resultHeader) detectedMime = resultHeader.toLowerCase();
    }
  }

  if (!base64) {
    throw new Error('Unable to read the selected photo.');
  }

  let mime = detectedMime.startsWith('image/') ? detectedMime : '';
  if (!mime) {
    const cleanUri = uri.split('?')[0].toLowerCase();
    if (cleanUri.endsWith('.png')) mime = 'image/png';
    else if (cleanUri.endsWith('.webp')) mime = 'image/webp';
    else if (cleanUri.endsWith('.bmp')) mime = 'image/bmp';
    else mime = 'image/jpeg';
  }
  if (mime === 'image/jpg') mime = 'image/jpeg';

  return `data:${mime};base64,${base64.replace(/\s+/g, '')}`;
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
  return [];
}

export async function getVehicle(_id: string): Promise<Vehicle> {
  throw new Error('Vehicle service is not connected yet.');
}

export async function createVehicle(_ownerId: string, _payload: CreateVehiclePayload): Promise<Vehicle> {
  throw new Error('Vehicle service is not connected yet.');
}

export async function updateVehicle(_id: string, _ownerId: string, _payload: CreateVehiclePayload): Promise<Vehicle> {
  throw new Error('Vehicle service is not connected yet.');
}
