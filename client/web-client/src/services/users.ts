import type { AdminUser, UserRole } from '@/types'
import { requireSupabase, supabase } from './supabase'

export const ALL_USER_ROLES: UserRole[] = ['Super Admin', 'System Admin', 'Security Personnel', 'Gate Operator', 'Viewer']

export interface ProfileRow {
  id: string
  email: string
  full_name: string | null
  contact_number: string | null
  role: string
  status: string
  created_at?: string | null
  last_login?: string | null
}

export interface AdminProfileUpdate {
  name: string
  contactNumber: string
  role: UserRole
  status: 'Active' | 'Inactive'
}

function isUserRole(value: string): value is UserRole {
  return ALL_USER_ROLES.includes(value as UserRole)
}

export function mapProfile(row: ProfileRow): AdminUser {
  return {
    id: row.id,
    name: row.full_name?.trim() || row.email,
    email: row.email,
    contactNumber: row.contact_number?.trim() || '',
    role: isUserRole(row.role) ? row.role : 'Viewer',
    status: row.status === 'Active' ? 'Active' : 'Inactive',
    lastLogin: row.last_login || '—',
    createdAt: row.created_at || new Date().toISOString(),
  }
}

function friendlyAuthError(message?: string, status?: number): string {
  const normalized = (message || '').toLowerCase()
  if (normalized.includes('invalid login credentials')) return 'Invalid email or password.'
  if (normalized.includes('email not confirmed')) return 'Email address is not confirmed. Check your inbox or ask an administrator to confirm the account.'
  if (normalized.includes('failed to fetch') || normalized.includes('networkerror')) return 'Supabase could not be reached. Check your network connection and Supabase URL.'
  if (status === 429 || normalized.includes('rate limit') || normalized.includes('too many requests')) return 'Too many requests. Please wait a moment and try again.'
  return message || 'Authentication failed. Please try again.'
}

export async function fetchProfiles(): Promise<AdminUser[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('profiles')
    .select('id,email,full_name,contact_number,role,status,created_at,last_login')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  return ((data || []) as ProfileRow[]).map(mapProfile)
}

export async function fetchProfile(userId: string): Promise<AdminUser | null> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('profiles')
    .select('id,email,full_name,contact_number,role,status,created_at,last_login')
    .eq('id', userId)
    .maybeSingle()
  if (error) throw new Error(error.message)
  return data ? mapProfile(data as ProfileRow) : null
}

export async function signInWithEmail(email: string, password: string): Promise<AdminUser> {
  const client = requireSupabase()
  const normalizedEmail = email.trim().toLowerCase()
  const { data, error } = await client.auth.signInWithPassword({ email: normalizedEmail, password })
  if (error || !data.user) {
    throw new Error(friendlyAuthError(error?.message, error?.status))
  }

  let profile: AdminUser | null
  try {
    profile = await fetchProfile(data.user.id)
  } catch {
    await client.auth.signOut().catch(() => {})
    throw new Error('Unable to load your profile. Apply the Supabase profiles migration and try again.')
  }

  if (!profile) {
    await client.auth.signOut().catch(() => {})
    throw new Error('No profile is linked to this account. Contact an administrator.')
  }

  if (profile.status !== 'Active') {
    await client.auth.signOut().catch(() => {})
    throw new Error('Account inactive. Contact an administrator to activate your account.')
  }

  let lastLogin = profile.lastLogin
  try {
    const { data: touched, error: touchError } = await client.rpc('touch_last_login')
    if (!touchError && typeof touched === 'string') lastLogin = touched
  } catch {
    // Non-blocking: last_login is updated by the migration RPC when available.
  }

  return { ...profile, lastLogin }
}

export async function signOutSupabase(): Promise<void> {
  if (!supabase) return
  try {
    await supabase.auth.signOut()
  } catch {
    // Local session is always cleared even if the remote sign-out request fails.
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  const client = requireSupabase()
  const redirectTo = typeof window !== 'undefined' ? `${window.location.origin}/reset-password` : undefined
  const { error } = await client.auth.resetPasswordForEmail(email.trim().toLowerCase(), { redirectTo })
  if (error) throw new Error(friendlyAuthError(error.message, error.status))
}

export async function updateOwnProfile(name: string, contactNumber: string): Promise<AdminUser> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('update_own_profile', {
    p_full_name: name.trim(),
    p_contact_number: contactNumber.trim(),
  })
  if (error) throw new Error(error.message)
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Unable to load the updated profile.')
  return mapProfile(row as ProfileRow)
}

export async function updateAdminProfile(userId: string, patch: AdminProfileUpdate): Promise<AdminUser> {
  const client = requireSupabase()
  const { data, error } = await client.rpc('admin_update_user_profile', {
    p_user_id: userId,
    p_full_name: patch.name.trim(),
    p_contact_number: patch.contactNumber.trim(),
    p_role: patch.role,
    p_status: patch.status,
  })
  if (error) throw new Error(error.message)
  const row = Array.isArray(data) ? data[0] : data
  if (!row) throw new Error('Unable to load the updated user.')
  return mapProfile(row as ProfileRow)
}

export async function completePasswordReset(password: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.auth.updateUser({ password })
  if (error) throw new Error(friendlyAuthError(error.message, error.status))
}
