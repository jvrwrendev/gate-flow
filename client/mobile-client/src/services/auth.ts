import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from './api';
import { isSupabaseConfigured, requireSupabase } from './supabase';
import type { AuthSession, LoginPayload, RegisterPayload, RegisterResult, User } from '@/src/types';

const REMEMBER_ME_KEY = 'gateguard:remember-me';

export async function getRememberMePreference(): Promise<boolean> {
  try {
    const value = await AsyncStorage.getItem(REMEMBER_ME_KEY);
    return value !== 'false';
  } catch {
    return true;
  }
}

export async function setRememberMePreference(remember: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(REMEMBER_ME_KEY, remember ? 'true' : 'false');
  } catch {
    // Preference persistence is non-blocking.
  }
}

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

type ProfileRow = {
  id: string;
  email: string;
  full_name: string | null;
  contact_number: string | null;
  status: string;
  role: string | null;
  profile_image_path?: string | null;
};

const defaultNotificationPrefs = {
  approvals: true,
  entryExit: true,
  security: true,
  visitorUpdates: true,
  emailDigest: false,
} as const;

function friendlyLoginError(message?: string, status?: number): string {
  const normalized = (message || '').toLowerCase();
  if (normalized.includes('invalid login credentials')) return 'Invalid email or password.';
  if (normalized.includes('email not confirmed')) {
    return 'Email address is not confirmed. Contact an administrator.';
  }
  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return 'Could not reach Supabase. Check your internet connection and try again.';
  }
  if (status === 429 || normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (normalized.includes('supabase is not configured')) {
    return 'Supabase is not configured. Please check the app environment settings.';
  }
  return message || 'Unable to sign in. Please try again.';
}

async function fetchOwnProfile(userId: string): Promise<ProfileRow | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('profiles')
    .select('id,email,full_name,contact_number,status,role,profile_image_path')
    .eq('id', userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as ProfileRow | null) ?? null;
}

async function getAvatarUrl(userId: string, path?: string | null): Promise<string | undefined> {
  if (!path) return undefined;
  try {
    const client = requireSupabase();
    const { data, error } = await client.storage
      .from('registration-documents')
      .createSignedUrl(path, 60 * 60);
    if (error || !data?.signedUrl) return undefined;
    return data.signedUrl;
  } catch {
    return undefined;
  }
}

function buildSessionUser(profile: ProfileRow, avatarUrl?: string): User {
  return {
    id: profile.id,
    email: profile.email,
    name: profile.full_name?.trim() || profile.email,
    phone: profile.contact_number?.trim() || '',
    avatarUrl,
    role: 'Mobile User',
    notificationPrefs: { ...defaultNotificationPrefs },
  };
}

async function inactiveMessageFor(userId: string, profileStatus: string): Promise<string> {
  const client = requireSupabase();
  let requestStatus = '';
  let rejectionReason = '';
  try {
    const { data } = await client
      .from('registration_requests')
      .select('status,rejection_reason')
      .eq('user_id', userId)
      .maybeSingle();
    const row = data as { status?: string; rejection_reason?: string | null } | null;
    requestStatus = row?.status || '';
    rejectionReason = row?.rejection_reason || '';
  } catch {
    // fall back to profile status message
  }

  if (requestStatus === 'suspended') {
    return 'Your account has been suspended. Contact an administrator for assistance.';
  }
  if (profileStatus === 'Pending' || requestStatus === 'pending') {
    return 'Your account is still under review. You can sign in once an administrator approves it.';
  }
  if (profileStatus === 'Rejected' || requestStatus === 'rejected') {
    return rejectionReason
      ? `Your registration was rejected: ${rejectionReason}`
      : 'Your registration was rejected. Contact an administrator for assistance.';
  }
  return 'Account inactive. Contact an administrator to activate your account.';
}

export async function restoreSession(): Promise<AuthSession | null> {
  if (!isSupabaseConfigured) return null;
  const client = requireSupabase();

  const rememberMe = await getRememberMePreference();
  if (!rememberMe) {
    await client.auth.signOut().catch(() => {});
    return null;
  }

  const { data, error } = await client.auth.getSession();
  if (error) return null;
  const session = data.session;
  if (!session?.user) return null;

  const profile = await fetchOwnProfile(session.user.id);
  if (!profile || profile.status !== 'Active') {
    await client.auth.signOut().catch(() => {});
    return null;
  }
  const avatarUrl = await getAvatarUrl(profile.id, profile.profile_image_path);
  return {
    user: buildSessionUser(profile, avatarUrl),
    token: session.access_token,
  };
}

export async function logout(): Promise<void> {
  if (!isSupabaseConfigured) return;
  try {
    await requireSupabase().auth.signOut();
  } catch {
    // Local state is cleared regardless of remote sign-out failures.
  }
}

export async function login(payload: LoginPayload): Promise<AuthSession> {
  if (!isSupabaseConfigured) {
    throw new Error('Supabase is not configured. Set EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in client/mobile-client/.env.');
  }
  const client = requireSupabase();
  const email = payload.email.trim().toLowerCase();

  await setRememberMePreference(payload.rememberMe ?? true);

  const { data, error } = await client.auth.signInWithPassword({ email, password: payload.password });
  if (error || !data.session || !data.user) {
    throw new Error(friendlyLoginError(error?.message, error?.status));
  }

  let profile: ProfileRow | null;
  try {
    profile = await fetchOwnProfile(data.user.id);
  } catch {
    await client.auth.signOut().catch(() => {});
    throw new Error('Unable to load your profile. Make sure the Supabase profiles migration has been applied.');
  }

  if (!profile) {
    await client.auth.signOut().catch(() => {});
    throw new Error('No profile is linked to this account. Contact an administrator.');
  }

  if (profile.status !== 'Active') {
    const message = await inactiveMessageFor(profile.id, profile.status);
    await client.auth.signOut().catch(() => {});
    throw new Error(message);
  }

  const avatarUrl = await getAvatarUrl(profile.id, profile.profile_image_path);
  try {
    await client.rpc('touch_last_login');
  } catch {
    // Non-blocking: last_login update is optional.
  }

  return {
    user: buildSessionUser(profile, avatarUrl),
    token: data.session.access_token,
  };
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
