import { API_BASE_URL } from './api';
import type { AuthSession, LoginPayload, RegisterPayload, RegisterResult, User } from '@/src/types';

function makeUser(payload: { id: string; email: string; name: string; phone: string; unit?: string }): User {
  return {
    id: payload.id,
    email: payload.email,
    name: payload.name,
    phone: payload.phone,
    unit: payload.unit,
    role: 'Mobile User',
    notificationPrefs: {
      approvals: true,
      entryExit: true,
      security: true,
      visitorUpdates: true,
      emailDigest: false,
    },
  };
}

function friendlyAuthError(message?: string): string {
  const normalized = (message || '').toLowerCase();
  if (normalized.includes('already registered') || normalized.includes('already been registered') || normalized.includes('already exists')) {
    return 'An account with this email already exists.';
  }
  if (normalized.includes('password')) return message || 'Password does not meet requirements.';
  if (normalized.includes('invalid email')) return 'Please enter a valid email address.';
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return 'Could not reach the registration server. Check your internet connection and API URL.';
  }
  return message || 'Unable to create account. Please try again.';
}

async function uriToDataUrl(uri: string): Promise<string> {
  if (/^data:image\/(jpeg|jpg|png|webp);base64,/i.test(uri)) return uri;

  let base64 = '';
  let blobType = '';
  if (uri.startsWith('data:')) {
    const comma = uri.indexOf(',');
    base64 = comma >= 0 ? uri.slice(comma + 1) : '';
  } else {
    const response = await fetch(uri);
    if (!response.ok) throw new Error('Unable to read the selected image.');
    const blob = await response.blob();
    blobType = (blob.type || '').toLowerCase();
    const result = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read the selected image.'));
      reader.readAsDataURL(blob);
    });
    const comma = result.indexOf(',');
    base64 = comma >= 0 ? result.slice(comma + 1) : result;
  }

  if (!base64) throw new Error('Unable to read the selected image.');

  // Determine a real image mime type; RN FileReader may report empty/octet-stream.
  const clean = uri.split('?')[0].toLowerCase();
  let mime = blobType.startsWith('image/') ? blobType : '';
  if (!mime) {
    if (clean.endsWith('.png')) mime = 'image/png';
    else if (clean.endsWith('.webp')) mime = 'image/webp';
    else if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) mime = 'image/jpeg';
    else if (uri.startsWith('data:image/')) mime = uri.slice(5, uri.indexOf(';'));
    else mime = 'image/jpeg';
  }
  if (mime === 'image/jpg') mime = 'image/jpeg';
  return `data:${mime};base64,${base64}`;
}

/**
 * Submits a registration request through the GATEGUARD API.
 * The API uses the server-side service role to create a pre-confirmed auth user,
 * upload the private ID/profile images, and store the pending request for admin review.
 * No Supabase email confirmation is required on the mobile client.
 */
export async function register(payload: RegisterPayload): Promise<RegisterResult> {
  const email = payload.email.trim().toLowerCase();

  let profileImage: string;
  let idImage: string;
  let idBackImage: string;
  try {
    [profileImage, idImage, idBackImage] = await Promise.all([
      uriToDataUrl(payload.profileImageUri),
      uriToDataUrl(payload.idImageUri),
      uriToDataUrl(payload.idBackImageUri),
    ]);
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : 'Unable to read the selected images.');
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}/api/registrations`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: payload.name.trim(),
        email,
        phone: payload.phone.trim(),
        gender: payload.gender,
        idType: payload.idType,
        password: payload.password,
        profileImage,
        idImage,
        idBackImage,
      }),
    });
  } catch {
    throw new Error(
      `Could not reach the registration server at ${API_BASE_URL}. Make sure the API is running and EXPO_PUBLIC_API_BASE_URL is reachable from your device.`
    );
  }

  let data: any = null;
  try {
    data = await response.json();
  } catch {
    data = null;
  }

  if (!response.ok) {
    throw new Error(friendlyAuthError(data?.error || data?.message));
  }

  return {
    status: 'pending_review',
    email,
    message:
      data?.message ||
      'Your account request has been submitted. A System Admin or Super Admin will review and approve it before you can sign in.',
  };
}

export async function login(_payload: LoginPayload): Promise<AuthSession> {
  throw new Error('Sign-in is not available yet. Connect the mobile app to an authentication service.');
}

export async function forgotPassword(_email: string): Promise<void> {
  throw new Error('Password reset is not available yet. Connect the mobile app to an authentication service.');
}

export async function updateUser(
  userId: string,
  updates: Partial<Pick<User, 'name' | 'phone' | 'unit' | 'notificationPrefs'>>
): Promise<User> {
  // Local profile update placeholder (no mock seed data).
  return makeUser({
    id: userId,
    email: '',
    name: updates.name ?? '',
    phone: updates.phone ?? '',
    unit: updates.unit,
  });
}
