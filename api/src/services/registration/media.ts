import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '../supabase.ts';
import { HttpError } from './RequestAuth.ts';

export const PHOTO_BUCKET = 'vehicle-photos';
const SIGNED_URL_TTL_SECONDS = 60 * 60 * 24;

export type ParsedImage = { buffer: Buffer; contentType: string; ext: string };

const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function detectImageType(buffer: Buffer): { contentType: string; ext: string } | null {
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { contentType: 'image/jpeg', ext: 'jpg' };
  }
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47 &&
    buffer[4] === 0x0d && buffer[5] === 0x0a && buffer[6] === 0x1a && buffer[7] === 0x0a
  ) {
    return { contentType: 'image/png', ext: 'png' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { contentType: 'image/webp', ext: 'webp' };
  }
  return null;
}

export function parseImageDataUrl(value: unknown, label: string): ParsedImage {
  if (typeof value !== 'string' || !value.trim()) {
    throw new HttpError(`${label} is required.`, 400);
  }
  const trimmed = value.trim();

  let base64: string | null = null;
  const dataUrlMatch = /^data:([^,]*),([\s\S]+)$/i.exec(trimmed);
  if (dataUrlMatch) {
    if (!/;base64$/i.test(dataUrlMatch[1])) {
      throw new HttpError(`${label} must be a JPG, PNG, or WEBP image.`, 400);
    }
    base64 = dataUrlMatch[2];
  } else if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    base64 = trimmed;
  }
  if (!base64) {
    throw new HttpError(`${label} must be a JPG, PNG, or WEBP image.`, 400);
  }

  const buffer = Buffer.from(base64.replace(/\s+/g, ''), 'base64');
  if (!buffer.length) throw new HttpError(`${label} is empty.`, 400);
  if (buffer.length > 10 * 1024 * 1024) throw new HttpError(`${label} must be 10 MB or smaller.`, 400);

  const detected = detectImageType(buffer);
  if (!detected || !MIME_EXT[detected.contentType]) {
    throw new HttpError(`${label} must be a JPG, PNG, or WEBP image.`, 400);
  }
  return { buffer, contentType: detected.contentType, ext: detected.ext };
}

export async function uploadPrivateImage(
  ownerId: string,
  category: 'vehicles' | 'visitor-passes',
  image: ParsedImage
): Promise<string> {
  const path = `${ownerId}/${category}/${randomUUID()}.${image.ext}`;
  const { error } = await getSupabaseAdmin().storage
    .from(PHOTO_BUCKET)
    .upload(path, image.buffer, { contentType: image.contentType, upsert: false });
  if (error) throw new HttpError(`Unable to upload image: ${error.message}`, 500);
  return path;
}

export async function signedImageUrl(path?: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await getSupabaseAdmin().storage
    .from(PHOTO_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  if (error || !data?.signedUrl) return null;
  return data.signedUrl;
}

export async function deletePrivateImages(paths: Array<string | null | undefined>): Promise<void> {
  const clean = paths.filter((path): path is string => Boolean(path));
  if (!clean.length) return;
  await getSupabaseAdmin().storage.from(PHOTO_BUCKET).remove(clean).catch(() => {});
}

export function isUniqueViolation(error: any): boolean {
  return error?.code === '23505' || /duplicate key|unique constraint/i.test(String(error?.message || ''));
}
