import { api } from './api'
import type {
  VehicleColor,
  VehicleType,
  VisitorApplication,
  VisitorApplicationStatus,
  VisitorApplicationTimelineEvent,
} from '@/types'

export type ApiVisitorPassStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'completed' | 'expired'
export type ApiVisitorPassAction = 'review' | 'approve' | 'reject' | 'complete'

export interface ApiVisitorPass {
  id: string
  reference: string
  hostUserId: string
  hostName: string
  hostEmail: string
  visitorName: string
  visitorPhone: string | null
  purpose: string
  vehiclePlate: string
  vehicleType: string
  vehicleBrand: string
  vehicleModel: string
  vehicleColor: string
  vehiclePhotoUrl: string | null
  scheduledStart: string
  scheduledEnd: string
  notes: string | null
  status: ApiVisitorPassStatus
  requestedAt: string
  reviewedAt: string | null
  reviewedBy: string | null
  rejectionReason: string | null
  reviewNotes: string | null
  updatedAt: string
}

function mapStatus(status: ApiVisitorPassStatus): VisitorApplicationStatus {
  switch (status) {
    case 'under_review': return 'Under Review'
    case 'approved': return 'Approved'
    case 'rejected': return 'Rejected'
    case 'completed': return 'Completed'
    case 'expired': return 'Expired'
    case 'pending':
    default:
      return 'Pending'
  }
}

function buildTimeline(row: ApiVisitorPass, status: VisitorApplicationStatus): VisitorApplicationTimelineEvent[] {
  const timeline: VisitorApplicationTimelineEvent[] = [
    {
      id: `${row.id}-submitted`,
      status: 'Submitted',
      label: 'Request submitted',
      description: 'Visitor pass request was submitted from the mobile app.',
      timestamp: row.requestedAt,
      actor: row.hostName,
    },
  ]

  if (status !== 'Pending') {
    const timestamp = status === 'Expired' ? row.scheduledEnd : row.reviewedAt || row.updatedAt
    const description =
      row.rejectionReason ||
      row.reviewNotes ||
      (status === 'Expired'
        ? 'The approved visitor pass expired after its scheduled end time.'
        : `Application marked ${status.toLowerCase()}.`)
    timeline.push({
      id: `${row.id}-${status.toLowerCase().replace(/\s+/g, '-')}`,
      status,
      label: status,
      description,
      timestamp,
      actor: row.reviewedBy || 'System Admin',
    })
  }

  return timeline
}

export function mapVisitorApplication(row: ApiVisitorPass): VisitorApplication {
  const status = mapStatus(row.status)
  const model = [row.vehicleBrand, row.vehicleModel].filter(Boolean).join(' ')
  return {
    id: row.id,
    reference: row.reference,
    visitorName: row.visitorName,
    visitorPhone: row.visitorPhone || undefined,
    requestedById: row.hostUserId,
    requestedByName: row.hostName,
    requestedByEmail: row.hostEmail,
    vehiclePlate: row.vehiclePlate,
    vehicleType: row.vehicleType as VehicleType,
    vehicleModel: model || row.vehicleModel,
    vehicleColor: row.vehicleColor as VehicleColor,
    vehiclePhotoUrl: row.vehiclePhotoUrl || undefined,
    purpose: row.purpose,
    visitStart: row.scheduledStart,
    visitEnd: row.scheduledEnd,
    submittedAt: row.requestedAt,
    reviewedAt: row.reviewedAt || undefined,
    approvedAt: status === 'Approved' ? row.reviewedAt || undefined : undefined,
    rejectedAt: status === 'Rejected' ? row.reviewedAt || undefined : undefined,
    completedAt: status === 'Completed' ? row.reviewedAt || undefined : undefined,
    expiredAt: status === 'Expired' ? row.reviewedAt || row.scheduledEnd : undefined,
    status,
    remarks: row.reviewNotes || '',
    rejectionReason: row.rejectionReason || undefined,
    gateAccess: 'Plate',
    currentlyInside: false,
    timeline: buildTimeline(row, status),
  }
}

export async function fetchAdminVisitorPasses(search = ''): Promise<ApiVisitorPass[]> {
  const qs = search ? `?search=${encodeURIComponent(search)}` : ''
  const res = await api.get<{ passes: ApiVisitorPass[] }>(`/api/admin/visitor-passes${qs}`)
  return res.passes || []
}

export async function fetchAdminVisitorPass(id: string): Promise<ApiVisitorPass> {
  const res = await api.get<{ pass: ApiVisitorPass }>(`/api/admin/visitor-passes/${encodeURIComponent(id)}`)
  return res.pass
}

export async function applyVisitorPassAction(
  id: string,
  action: ApiVisitorPassAction,
  note?: string
): Promise<ApiVisitorPass> {
  const res = await api.post<{ pass: ApiVisitorPass }>(
    `/api/admin/visitor-passes/${encodeURIComponent(id)}/${action}`,
    note ? { note } : {}
  )
  return res.pass
}
