import type { IncomingMessage } from 'node:http';
import { getSupabaseAdmin } from '../supabase.ts';

export class HttpError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.name = 'HttpError';
    this.status = status;
  }
}

export type AuthProfile = {
  id: string;
  email: string;
  fullName: string;
  role: string;
  status: string;
  contactNumber: string;
};

export const ADMIN_VIEW_ROLES = ['Super Admin', 'System Admin', 'Security Personnel'] as const;
export const ADMIN_MANAGE_ROLES = ['Super Admin', 'System Admin'] as const;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_RE.test(value);
}

export function getBearerToken(req: IncomingMessage): string | null {
  const header = req.headers['authorization'];
  if (typeof header === 'string' && header.toLowerCase().startsWith('bearer ')) {
    return header.slice(7).trim() || null;
  }
  return null;
}

export function hasRole(profile: AuthProfile, roles: readonly string[]): boolean {
  return roles.includes(profile.role);
}

export function assertRole(profile: AuthProfile, roles: readonly string[], message = 'You do not have permission to perform this action.') {
  if (!hasRole(profile, roles)) throw new HttpError(message, 403);
}

export async function requireAuthProfile(req: IncomingMessage): Promise<AuthProfile> {
  const token = getBearerToken(req);
  if (!token) throw new HttpError('Authentication required.', 401);

  const client = getSupabaseAdmin();
  const { data: authData, error: authError } = await client.auth.getUser(token);
  if (authError || !authData.user) {
    throw new HttpError('Your session is invalid or has expired. Please sign in again.', 401);
  }

  const { data: profile, error: profileError } = await (client.from('profiles') as any)
    .select('id,email,full_name,role,status,contact_number')
    .eq('id', authData.user.id)
    .maybeSingle();

  if (profileError) throw new HttpError(profileError.message, 500);
  if (!profile) throw new HttpError('Your profile could not be found.', 403);
  if (profile.status !== 'Active') throw new HttpError('Your account is not active.', 403);

  return {
    id: String(profile.id),
    email: String(profile.email || ''),
    fullName: String(profile.full_name || profile.email || ''),
    role: String(profile.role || ''),
    status: String(profile.status || ''),
    contactNumber: String(profile.contact_number || ''),
  };
}
