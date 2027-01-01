import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL } from './api';
import { isSupabaseConfigured, requireSupabase } from './supabase';
import type {
  AuthSession,
  Gender,
  IdType,
  LoginPayload,
  RegisterPayload,
  RegisterResult,
  UpdateUserPayload,
  User,
} from '@/src/types';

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

function normalizePhPhone(value: string): string {
  const raw = value.replace(/\D/g, '');
  const local = raw.replace(/^63/, '').replace(/^0/, '');
  if (!/^9\d{9}$/.test(local)) {
    throw new Error('Enter a valid PH mobile number (10 digits starting with 9).');
  }
  return `+63${local}`;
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
  gender?: string | null;
  unit?: string | null;
  profile_image_path?: string | null;
};

type RegistrationRow = {
  gender?: string | null;
  id_type?: string | null;
  profile_image_path?: string | null;
  id_image_path?: string | null;
  id_back_image_path?: string | null;
  status?: string | null;
  rejection_reason?: string | null;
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
  const selectWithUnit = 'id,email,full_name,contact_number,status,role,gender,unit,profile_image_path';
  const { data, error } = await client
    .from('profiles')
    .select(selectWithUnit)
    .eq('id', userId)
    .maybeSingle();

  if (error && /unit/i.test(error.message)) {
    // Keep login working until the personal-info migration is applied.
    const fallback = await client
      .from('profiles')
      .select('id,email,full_name,contact_number,status,role,gender,profile_image_path')
      .eq('id', userId)
      .maybeSingle();
    if (fallback.error) throw new Error(fallback.error.message);
    return (fallback.data as ProfileRow | null) ?? null;
  }

  if (error) throw new Error(error.message);
  return (data as ProfileRow | null) ?? null;
}

async function fetchOwnRegistration(userId: string): Promise<RegistrationRow | null> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('registration_requests')
    .select('gender,id_type,profile_image_path,id_image_path,id_back_image_path,status,rejection_reason')
    .eq('user_id', userId)
    .maybeSingle();
  if (error) return null;
  return (data as RegistrationRow | null) ?? null;
}

async function getSignedDocumentUrl(path?: string | null): Promise<string | undefined> {
  if (!path) return undefined;
  try {
    const client = requireSupabase();
    const { data, error } = await client.storage
      .from('registration-documents')
      .createSignedUrl(path, 60 * 60 * 24);
    if (error || !data?.signedUrl) return undefined;
    return data.signedUrl;
  } catch {
    return undefined;
  }
}

function buildSessionUser(
  profile: ProfileRow,
  registration: RegistrationRow | null,
  urls: { avatarUrl?: string; idFrontImageUrl?: string; idBackImageUrl?: string }
): User {
  const gender = (profile.gender || registration?.gender || undefined) as Gender | undefined;
  const idType = (registration?.id_type || undefined) as IdType | undefined;
  const verificationStatus = (
    registration?.status || (profile.status === 'Active' ? 'approved' : profile.status.toLowerCase())
  ) as User['verificationStatus'];
  return {
    id: profile.id,
    email: profile.email,
    name: profile.full_name?.trim() || profile.email,
    phone: profile.contact_number?.trim() || '',
    avatarUrl: urls.avatarUrl,
    unit: profile.unit?.trim() || undefined,
    gender,
    idType,
    idFrontImageUrl: urls.idFrontImageUrl,
    idBackImageUrl: urls.idBackImageUrl,
    verificationStatus,
    rejectionReason: registration?.rejection_reason || undefined,
    role: 'Mobile User',
    notificationPrefs: { ...defaultNotificationPrefs },
  };
}

async function loadSessionUser(profile: ProfileRow): Promise<User> {
  const registration = await fetchOwnRegistration(profile.id);
  const profileImagePath = profile.profile_image_path || registration?.profile_image_path;
  const [avatarUrl, idFrontImageUrl, idBackImageUrl] = await Promise.all([
    getSignedDocumentUrl(profileImagePath),
    getSignedDocumentUrl(registration?.id_image_path),
    getSignedDocumentUrl(registration?.id_back_image_path),
  ]);
  return buildSessionUser(profile, registration, { avatarUrl, idFrontImageUrl, idBackImageUrl });
}

function base64ToUint8Array(base64: string): Uint8Array {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const clean = base64.replace(/[^A-Za-z0-9+/=]/g, '');
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const bytes = new Uint8Array((clean.length * 3) / 4 - padding);
  let offset = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const a = alphabet.indexOf(clean[i]);
    const b = alphabet.indexOf(clean[i + 1]);
    const c = clean[i + 2] === '=' ? 0 : alphabet.indexOf(clean[i + 2]);
    const d = clean[i + 3] === '=' ? 0 : alphabet.indexOf(clean[i + 3]);
    if (a < 0 || b < 0 || c < 0 || d < 0) continue;

    bytes[offset++] = (a << 2) | (b >> 4);
    if (clean[i + 2] !== '=') bytes[offset++] = ((b & 15) << 4) | (c >> 2);
    if (clean[i + 3] !== '=') bytes[offset++] = ((c & 3) << 6) | d;
  }

  return bytes;
}

async function uploadProfileImage(userId: string, uri: string): Promise<string> {
  const dataUrl = await uriToDataUrl(uri);
  const comma = dataUrl.indexOf(',');
  const mimeMatch = /^data:([^;]+);base64,/i.exec(dataUrl);
  const mime = (mimeMatch?.[1] || 'image/jpeg').toLowerCase();
  const bytes = base64ToUint8Array(dataUrl.slice(comma + 1));

  const ext = mime === 'image/png' ? 'png' : mime === 'image/webp' ? 'webp' : 'jpg';
  const path = `${userId}/profile-${Date.now()}.${ext}`;
  const client = requireSupabase();
  const { error } = await client.storage
    .from('registration-documents')
    .upload(path, bytes, { contentType: mime, upsert: true });
  if (error) throw new Error(`Unable to upload profile image: ${error.message}`);
  return path;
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
  const user = await loadSessionUser(profile);
  return {
    user,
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

  const user = await loadSessionUser(profile);
  try {
    await client.rpc('touch_last_login');
  } catch {
    // Non-blocking: last_login update is optional.
  }

  return {
    user,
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

export async function updateUser(currentUser: User, updates: UpdateUserPayload): Promise<User> {
  const hasProfileUpdates =
    updates.name !== undefined ||
    updates.phone !== undefined ||
    updates.gender !== undefined ||
    updates.unit !== undefined ||
    updates.profileImageUri !== undefined;

  if (!hasProfileUpdates) {
    return {
      ...currentUser,
      notificationPrefs: updates.notificationPrefs ?? currentUser.notificationPrefs,
    };
  }

  const client = requireSupabase();
  const profile = await fetchOwnProfile(currentUser.id);
  if (!profile) throw new Error('Unable to load your profile.');

  const registration = await fetchOwnRegistration(currentUser.id);
  let profileImagePath = profile.profile_image_path || registration?.profile_image_path || null;

  if (updates.profileImageUri !== undefined) {
    if (!updates.profileImageUri) {
      profileImagePath = null;
    } else if (updates.profileImageUri !== currentUser.avatarUrl) {
      profileImagePath = await uploadProfileImage(currentUser.id, updates.profileImageUri);
    }
  }

  const fullName = (updates.name ?? currentUser.name).trim();
  const contactNumber = normalizePhPhone(updates.phone ?? currentUser.phone);
  const gender = updates.gender ?? currentUser.gender ?? null;
  const unit = updates.unit ?? currentUser.unit ?? null;

  const { error } = await client.rpc('update_own_personal_info', {
    p_full_name: fullName,
    p_contact_number: contactNumber,
    p_gender: gender,
    p_profile_image_path: profileImagePath,
    p_unit: unit,
  });

  if (error) {
    const normalized = error.message.toLowerCase();
    if (normalized.includes('could not find the function') || normalized.includes('schema cache')) {
      throw new Error(
        'Personal information updates are not available yet. Apply the latest Supabase migration and try again.'
      );
    }
    throw new Error(error.message || 'Unable to save your changes.');
  }

  const updatedProfile = (await fetchOwnProfile(currentUser.id)) ?? profile;
  const updatedUser = await loadSessionUser(updatedProfile);
  return {
    ...updatedUser,
    notificationPrefs: updates.notificationPrefs ?? currentUser.notificationPrefs,
  };
}
