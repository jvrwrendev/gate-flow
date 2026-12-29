import { requireSupabase, supabase } from './supabase';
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
  if (normalized.includes('already registered') || normalized.includes('already been registered')) {
    return 'An account with this email already exists.';
  }
  if (normalized.includes('password')) return message || 'Password does not meet requirements.';
  if (normalized.includes('invalid email')) return 'Please enter a valid email address.';
  if (normalized.includes('rate limit') || normalized.includes('too many requests')) {
    return 'Too many requests. Please wait a moment and try again.';
  }
  if (normalized.includes('failed to fetch') || normalized.includes('network')) {
    return 'Could not reach Supabase. Check your internet connection and Supabase URL.';
  }
  return message || 'Unable to create account. Please try again.';
}

function guessExt(uri: string): string {
  const clean = uri.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';
  return 'jpg';
}

function guessContentType(ext: string): string {
  if (ext === 'png') return 'image/png';
  if (ext === 'webp') return 'image/webp';
  return 'image/jpeg';
}

async function uploadRegistrationImage(userId: string, kind: 'profile' | 'id', uri: string): Promise<string> {
  const client = requireSupabase();
  const ext = guessExt(uri);
  const path = `${userId}/${kind}-${Date.now()}.${ext}`;
  const response = await fetch(uri);
  if (!response.ok) throw new Error('Unable to read the selected image.');
  const body = await response.arrayBuffer();
  const { error } = await client.storage
    .from('registration-documents')
    .upload(path, body, { contentType: guessContentType(ext), upsert: true });
  if (error) throw new Error(error.message || 'Unable to upload image.');
  return path;
}

export async function register(payload: RegisterPayload): Promise<RegisterResult> {
  const client = requireSupabase();
  const email = payload.email.trim().toLowerCase();

  const { data, error } = await client.auth.signUp({
    email,
    password: payload.password,
    options: {
      data: {
        full_name: payload.name.trim(),
        contact_number: payload.phone.trim(),
        gender: payload.gender,
        id_type: payload.idType,
        self_registration: 'true',
      },
    },
  });

  if (error || !data.user) {
    throw new Error(friendlyAuthError(error?.message));
  }

  const userId = data.user.id;

  // If email confirmation is enabled, Supabase may not return a session.
  // The DB trigger already creates the pending profile/request from signup metadata.
  // We store the selected images locally so they can be uploaded after confirmation/sign-in.
  if (!data.session) {
    try {
      const AsyncStorage = (await import('@react-native-async-storage/async-storage')).default;
      await AsyncStorage.setItem(
        `pending_registration_upload:${email}`,
        JSON.stringify({
          email,
          userId,
          name: payload.name.trim(),
          phone: payload.phone.trim(),
          gender: payload.gender,
          idType: payload.idType,
          profileImageUri: payload.profileImageUri,
          idImageUri: payload.idImageUri,
          createdAt: new Date().toISOString(),
        })
      );
    } catch {
      // Non-blocking: the account/request was already created by the DB trigger.
    }

    return {
      status: 'pending_review',
      email,
      message:
        'Your account was created. Please confirm your email address, then wait for admin review. If your verification images were not uploaded yet, sign in after confirmation to complete your registration.',
    };
  }

  try {
    const [profileImagePath, idImagePath] = await Promise.all([
      uploadRegistrationImage(userId, 'profile', payload.profileImageUri),
      uploadRegistrationImage(userId, 'id', payload.idImageUri),
    ]);

    const { error: reqError } = await client.from('registration_requests').upsert(
      {
        user_id: userId,
        email,
        full_name: payload.name.trim(),
        contact_number: payload.phone.trim(),
        gender: payload.gender,
        profile_image_path: profileImagePath,
        id_type: payload.idType,
        id_image_path: idImagePath,
        status: 'pending',
        rejection_reason: null,
        reviewed_by: null,
        reviewed_at: null,
      },
      { onConflict: 'user_id' }
    );
    if (reqError) throw new Error(reqError.message);

    // Keep profile aligned (trigger may have already created it).
    await client.from('profiles').update({
      full_name: payload.name.trim(),
      contact_number: payload.phone.trim(),
      gender: payload.gender,
      profile_image_path: profileImagePath,
      status: 'Pending',
    }).eq('id', userId);
  } catch (e: any) {
    // Best effort: sign out so an unreviewed account is not left signed in.
    await client.auth.signOut().catch(() => {});
    throw new Error(e?.message || 'Account was created but registration details could not be saved. Please contact support.');
  }

  // Never keep a pending self-registration signed in.
  await client.auth.signOut().catch(() => {});

  return {
    status: 'pending_review',
    email,
    message: 'Your account request was submitted. A System Admin or Super Admin will review and approve it before you can sign in.',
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
