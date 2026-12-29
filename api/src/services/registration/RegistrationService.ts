import { randomUUID } from 'node:crypto';
import { getSupabaseAdmin } from '../supabase.ts';

export class RegistrationError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'RegistrationError';
    this.status = status;
  }
}

export type RegistrationSubmission = {
  name?: unknown;
  email?: unknown;
  phone?: unknown;
  gender?: unknown;
  idType?: unknown;
  password?: unknown;
  profileImage?: unknown;
  idImage?: unknown;
  idBackImage?: unknown;
};

type ParsedImage = { buffer: Buffer; contentType: string; ext: string };

const GENDERS = new Set(['Male', 'Female', 'Other', 'Prefer not to say']);
const ID_TYPES = new Set(['national_id', 'drivers_license', 'other_valid_id']);
const MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function detectImageType(buffer: Buffer): { contentType: string; ext: string } | null {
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

function parseImage(value: unknown, label: string): ParsedImage {
  if (typeof value !== 'string' || !value.trim()) {
    throw new RegistrationError(`${label} is required.`);
  }
  const trimmed = value.trim();

  let base64: string | null = null;
  const dataUrlMatch = /^data:([^,]*),([\s\S]+)$/i.exec(trimmed);
  if (dataUrlMatch) {
    // Accept image data URLs as well as generic/empty mime data URLs produced by RN FileReader.
    if (!/;base64$/i.test(dataUrlMatch[1])) {
      throw new RegistrationError(`${label} must be a JPG, PNG, or WEBP image.`);
    }
    base64 = dataUrlMatch[2];
  } else if (/^[A-Za-z0-9+/=\s]+$/.test(trimmed)) {
    base64 = trimmed;
  }
  if (!base64) {
    throw new RegistrationError(`${label} must be a JPG, PNG, or WEBP image.`);
  }

  const buffer = Buffer.from(base64.replace(/\s+/g, ''), 'base64');
  if (!buffer.length) throw new RegistrationError(`${label} is empty.`);
  if (buffer.length > 10 * 1024 * 1024) throw new RegistrationError(`${label} must be 10 MB or smaller.`);

  // Trust the file signature, not the client-provided mime type.
  const detected = detectImageType(buffer);
  if (!detected) throw new RegistrationError(`${label} must be a JPG, PNG, or WEBP image.`);
  if (!MIME_EXT[detected.contentType]) throw new RegistrationError(`${label} must be a JPG, PNG, or WEBP image.`);
  return { buffer, contentType: detected.contentType, ext: detected.ext };
}

function normalizePhone(value: unknown): string {
  const raw = String(value ?? '').replace(/\D/g, '');
  const local = raw.replace(/^63/, '').replace(/^0/, '');
  if (!/^9\d{9}$/.test(local)) {
    throw new RegistrationError('Enter a valid PH mobile number (10 digits starting with 9).');
  }
  return `+63${local}`;
}

async function uploadImage(userId: string, kind: string, image: ParsedImage): Promise<string> {
  const client = getSupabaseAdmin();
  const path = `${userId}/${kind}-${randomUUID()}.${image.ext}`;
  const { error } = await client.storage
    .from('registration-documents')
    .upload(path, image.buffer, { contentType: image.contentType, upsert: true });
  if (error) throw new Error(`Unable to upload ${kind} image: ${error.message}`);
  return path;
}

export async function submitRegistration(input: RegistrationSubmission) {
  const fullName = String(input.name ?? '').trim();
  if (fullName.length < 2) throw new RegistrationError('Name is required.');
  const email = String(input.email ?? '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new RegistrationError('Please enter a valid email address.');
  const contactNumber = normalizePhone(input.phone);
  const gender = String(input.gender ?? '');
  if (!GENDERS.has(gender)) throw new RegistrationError('Please select a gender.');
  const idType = String(input.idType ?? '');
  if (!ID_TYPES.has(idType)) throw new RegistrationError('Please select a valid ID type.');
  const password = String(input.password ?? '');
  if (password.length < 6) throw new RegistrationError('Password must be at least 6 characters.');

  const profileImage = parseImage(input.profileImage, 'Profile image');
  const idImage = parseImage(input.idImage, 'Valid ID front image');
  const idBackImage = parseImage(input.idBackImage, 'Valid ID back image');

  const client = getSupabaseAdmin();

  // Server-side create with email pre-confirmed so mobile registration does not depend on
  // Supabase email confirmation (admin review is the verification step).
  const { data: created, error: createError } = await client.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      contact_number: contactNumber,
      gender,
      id_type: idType,
      self_registration: 'true',
    },
  });

  if (createError || !created.user) {
    const message = createError?.message || 'Unable to create account.';
    const normalized = message.toLowerCase();
    if (normalized.includes('already') || normalized.includes('registered') || normalized.includes('exists')) {
      throw new RegistrationError('An account with this email already exists.', 409);
    }
    if (normalized.includes('password')) {
      throw new RegistrationError(message, 400);
    }
    throw new RegistrationError('Unable to create account. Please try again.', 500);
  }

  const userId = created.user.id;
  const uploadedPaths: string[] = [];

  try {
    const [profileImagePath, idImagePath, idBackImagePath] = await Promise.all([
      uploadImage(userId, 'profile', profileImage),
      uploadImage(userId, 'id', idImage),
      uploadImage(userId, 'id-back', idBackImage),
    ]);
    uploadedPaths.push(profileImagePath, idImagePath, idBackImagePath);

    const { error: requestError } = await (client.from('registration_requests') as any).upsert(
      {
        user_id: userId,
        email,
        full_name: fullName,
        contact_number: contactNumber,
        gender,
        profile_image_path: profileImagePath,
        id_type: idType,
        id_image_path: idImagePath,
        id_back_image_path: idBackImagePath,
        status: 'pending',
        rejection_reason: null,
        reviewed_by: null,
        reviewed_at: null,
      },
      { onConflict: 'user_id' }
    );
    if (requestError) throw new Error(requestError.message);

    const { error: profileError } = await (client.from('profiles') as any)
      .update({
        full_name: fullName,
        contact_number: contactNumber,
        gender,
        profile_image_path: profileImagePath,
        status: 'Pending',
      })
      .eq('id', userId);
    if (profileError) throw new Error(profileError.message);
  } catch (err) {
    // Roll back partial registration so the user can retry with the same email.
    if (uploadedPaths.length) {
      await client.storage.from('registration-documents').remove(uploadedPaths).catch(() => {});
    }
    await client.auth.admin.deleteUser(userId).catch(() => {});
    throw new RegistrationError(err instanceof Error ? err.message : 'Unable to save registration.', 500);
  }

  return {
    status: 'pending_review' as const,
    email,
    message: 'Your account request has been submitted. A System Admin or Super Admin will review and approve it before you can sign in.',
  };
}
