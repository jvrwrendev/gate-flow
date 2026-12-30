import { requireSupabase } from './supabase'

export type RegistrationRequestStatus = 'pending' | 'approved' | 'rejected' | 'suspended'
export type RegistrationIdType = 'national_id' | 'drivers_license' | 'other_valid_id'

export interface RegistrationRequest {
  id: string
  userId: string
  email: string
  fullName: string
  contactNumber: string
  gender: string | null
  profileImagePath: string | null
  profileImageUrl: string | null
  idType: RegistrationIdType
  idImagePath: string | null
  idImageUrl: string | null
  idBackImagePath: string | null
  idBackImageUrl: string | null
  status: RegistrationRequestStatus
  rejectionReason: string | null
  reviewedBy: string | null
  reviewedAt: string | null
  createdAt: string
}

type Row = {
  id: string
  user_id: string
  email: string
  full_name: string | null
  contact_number: string | null
  gender: string | null
  profile_image_path: string | null
  id_type: RegistrationIdType
  id_image_path: string | null
  id_back_image_path: string | null
  status: RegistrationRequestStatus
  rejection_reason: string | null
  reviewed_by: string | null
  reviewed_at: string | null
  created_at: string
}

async function signedUrl(path: string | null): Promise<string | null> {
  if (!path) return null
  const client = requireSupabase()
  const { data, error } = await client.storage.from('registration-documents').createSignedUrl(path, 60 * 30)
  if (error) return null
  return data.signedUrl
}

function mapRow(row: Row, profileImageUrl: string | null, idImageUrl: string | null, idBackImageUrl: string | null): RegistrationRequest {
  return {
    id: row.id,
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name?.trim() || row.email,
    contactNumber: row.contact_number?.trim() || '',
    gender: row.gender ?? null,
    profileImagePath: row.profile_image_path ?? null,
    profileImageUrl,
    idType: row.id_type,
    idImagePath: row.id_image_path ?? null,
    idImageUrl,
    idBackImagePath: row.id_back_image_path ?? null,
    idBackImageUrl,
    status: row.status,
    rejectionReason: row.rejection_reason ?? null,
    reviewedBy: row.reviewed_by ?? null,
    reviewedAt: row.reviewed_at ?? null,
    createdAt: row.created_at,
  }
}

export async function fetchRegistrationRequest(id: string): Promise<RegistrationRequest | null> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('registration_requests')
    .select('id,user_id,email,full_name,contact_number,gender,profile_image_path,id_type,id_image_path,id_back_image_path,status,rejection_reason,reviewed_by,reviewed_at,created_at')
    .eq('id', id)
    .maybeSingle()
  if (error) throw new Error(error.message)
  if (!data) return null
  const row = data as Row
  return mapRow(row, await signedUrl(row.profile_image_path), await signedUrl(row.id_image_path), await signedUrl(row.id_back_image_path))
}

export async function fetchRegistrationRequests(): Promise<RegistrationRequest[]> {
  const client = requireSupabase()
  const { data, error } = await client
    .from('registration_requests')
    .select('id,user_id,email,full_name,contact_number,gender,profile_image_path,id_type,id_image_path,id_back_image_path,status,rejection_reason,reviewed_by,reviewed_at,created_at')
    .order('created_at', { ascending: false })
  if (error) throw new Error(error.message)
  const rows = (data || []) as Row[]
  return Promise.all(rows.map(async (row) => mapRow(row, await signedUrl(row.profile_image_path), await signedUrl(row.id_image_path), await signedUrl(row.id_back_image_path))))
}

export async function reviewRegistrationRequest(requestId: string, decision: 'approved' | 'rejected', rejectionReason?: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.rpc('review_registration_request', {
    p_request_id: requestId,
    p_decision: decision,
    p_rejection_reason: decision === 'rejected' ? (rejectionReason?.trim() || null) : null,
  })
  if (error) throw new Error(error.message)
}

export async function suspendRegistrationRequest(requestId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.rpc('admin_suspend_registration', { p_request_id: requestId })
  if (error) throw new Error(error.message)
}

export async function deleteRegistrationRequest(request: RegistrationRequest): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.rpc('admin_delete_registration', { p_request_id: request.id })
  if (error) throw new Error(error.message)

  const paths = [request.profileImagePath, request.idImagePath, request.idBackImagePath].filter(
    (path): path is string => Boolean(path)
  )
  if (paths.length) {
    // Best effort: the auth user and request are already deleted.
    await client.storage.from('registration-documents').remove(paths).catch(() => {})
  }
}

export function formatIdType(value: RegistrationIdType): string {
  if (value === 'national_id') return 'National ID'
  if (value === 'drivers_license') return "Driver's License"
  if (value === 'other_valid_id') return 'Other Valid ID'
  return value
}
