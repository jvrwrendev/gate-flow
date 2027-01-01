import { api } from './api'
import type { Application, Vehicle, VehicleColor, VehicleType } from '@/types'

export type ApiVehicleStatus = 'pending_verification' | 'pending_approval' | 'approved' | 'rejected' | 'suspended'
export type ApiVehicleAction = 'verify' | 'approve' | 'reject' | 'suspend' | 'restore'

export interface ApiVehicle {
  id: string
  reference: string
  ownerId: string
  ownerName: string
  ownerEmail: string
  ownerPhone: string
  plateNumber: string
  type: string
  brand: string
  model: string
  color: string
  photoUrl: string | null
  status: ApiVehicleStatus
  submittedAt: string
  reviewedAt: string | null
  reviewedBy: string | null
  rejectionReason: string | null
  reviewNotes: string | null
  createdAt: string
  updatedAt: string
}

export interface AdminOwner {
  id: string
  name: string
  email: string
  phone: string
  createdAt?: string
}

export interface AdminVehicleInput {
  ownerId: string
  plateNumber: string
  type: string
  brand: string
  model: string
  color: string
}

function formatDate(value: string): string {
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value
  return date.toLocaleDateString('en-PH', { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric' })
}

function vehicleStatus(status: ApiVehicleStatus): Vehicle['status'] {
  if (status === 'approved') return 'Authorized'
  if (status === 'suspended') return 'Suspended'
  if (status === 'rejected') return 'Denied'
  return 'Pending'
}

function applicationStatus(status: ApiVehicleStatus): Application['status'] {
  switch (status) {
    case 'pending_verification': return 'Pending Verification'
    case 'pending_approval': return 'Pending Approval'
    case 'approved': return 'Approved'
    case 'rejected':
    default:
      return 'Rejected'
  }
}

export function mapVehicle(row: ApiVehicle): Vehicle {
  return {
    id: row.id,
    plate: row.plateNumber,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    contact: row.ownerPhone,
    type: row.type as VehicleType,
    brand: row.brand,
    model: row.model,
    color: row.color as VehicleColor,
    registrationDate: formatDate(row.submittedAt),
    photoUrl: row.photoUrl || undefined,
    status: vehicleStatus(row.status),
  }
}

export function mapApplication(row: ApiVehicle): Application {
  const reviewed = row.reviewedAt
  return {
    id: row.id,
    reference: row.reference,
    ownerId: row.ownerId,
    ownerName: row.ownerName,
    email: row.ownerEmail,
    phone: row.ownerPhone,
    plate: row.plateNumber,
    type: row.type as VehicleType,
    brand: row.brand,
    model: row.model,
    color: row.color as VehicleColor,
    submitted: row.submittedAt,
    photoUrl: row.photoUrl || undefined,
    status: applicationStatus(row.status),
    remarks: row.reviewNotes || row.rejectionReason || '',
    purpose: 'Vehicle registration',
    verifiedAt: row.status !== 'pending_verification' && reviewed ? reviewed : undefined,
    approvedAt: row.status === 'approved' && reviewed ? reviewed : undefined,
    rejectedAt: row.status === 'rejected' && reviewed ? reviewed : undefined,
    rejectionReason: row.rejectionReason || undefined,
  }
}

export async function fetchAdminVehicles(params: {
  scope?: 'all' | 'registered' | 'applications'
  status?: string
  search?: string
} = {}): Promise<ApiVehicle[]> {
  const query = new URLSearchParams()
  if (params.scope) query.set('scope', params.scope)
  if (params.status) query.set('status', params.status)
  if (params.search) query.set('search', params.search)
  const qs = query.toString()
  const res = await api.get<{ vehicles: ApiVehicle[] }>(`/api/admin/vehicles${qs ? `?${qs}` : ''}`)
  return res.vehicles || []
}

export async function fetchAdminVehicle(id: string): Promise<ApiVehicle> {
  const res = await api.get<{ vehicle: ApiVehicle }>(`/api/admin/vehicles/${encodeURIComponent(id)}`)
  return res.vehicle
}

export async function createAdminVehicle(
  input: AdminVehicleInput,
  status: 'approved' | 'pending_verification' = 'approved'
): Promise<ApiVehicle> {
  const res = await api.post<{ vehicle: ApiVehicle }>('/api/admin/vehicles', { ...input, status })
  return res.vehicle
}

export async function updateAdminVehicle(id: string, input: AdminVehicleInput): Promise<ApiVehicle> {
  const res = await api.put<{ vehicle: ApiVehicle }>(`/api/admin/vehicles/${encodeURIComponent(id)}`, input)
  return res.vehicle
}

export async function deleteAdminVehicle(id: string): Promise<void> {
  await api.delete(`/api/admin/vehicles/${encodeURIComponent(id)}`)
}

export async function applyVehicleAction(
  id: string,
  action: ApiVehicleAction,
  note?: string
): Promise<ApiVehicle> {
  const res = await api.post<{ vehicle: ApiVehicle }>(
    `/api/admin/vehicles/${encodeURIComponent(id)}/${action}`,
    note ? { note } : {}
  )
  return res.vehicle
}

export async function fetchAdminOwners(): Promise<AdminOwner[]> {
  const res = await api.get<{ owners: AdminOwner[] }>('/api/admin/owners')
  return res.owners || []
}
