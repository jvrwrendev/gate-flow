import { api } from './api';
import { imageUriToDataUrl } from './media';
import type { CreateVisitorPassPayload, VisitorPass } from '@/src/types';

type ApiVisitorPass = {
  id: string;
  hostUserId: string;
  visitorName: string;
  visitorPhone: string | null;
  purpose: string;
  vehiclePlate: string;
  vehicleType: string;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleColor: string;
  vehiclePhotoUrl: string | null;
  scheduledStart: string;
  scheduledEnd: string;
  status: string;
  requestedAt: string;
  reviewedAt: string | null;
  notes: string | null;
};

function mapStatus(status: string): VisitorPass['status'] {
  switch (status) {
    case 'approved':
      return 'APPROVED';
    case 'rejected':
      return 'REJECTED';
    case 'completed':
      return 'USED';
    case 'expired':
      return 'EXPIRED';
    case 'under_review':
      return 'UNDER_REVIEW';
    case 'pending':
    default:
      return 'PENDING';
  }
}

function mapPass(row: ApiVisitorPass): VisitorPass {
  return {
    id: row.id,
    hostUserId: row.hostUserId,
    visitorName: row.visitorName,
    visitorPhone: row.visitorPhone ?? undefined,
    purpose: row.purpose,
    vehiclePlate: row.vehiclePlate,
    vehicleType: row.vehicleType as VisitorPass['vehicleType'],
    vehicleBrand: row.vehicleBrand,
    vehicleModel: row.vehicleModel,
    vehicleColor: row.vehicleColor,
    vehiclePhotoUrl: row.vehiclePhotoUrl ?? '',
    scheduledStart: row.scheduledStart,
    scheduledEnd: row.scheduledEnd,
    status: mapStatus(row.status),
    requestedAt: row.requestedAt,
    reviewedAt: row.reviewedAt ?? undefined,
    notes: row.notes ?? undefined,
  };
}

export async function listVisitorPasses(_hostUserId: string): Promise<VisitorPass[]> {
  const res = await api.get<{ passes: ApiVisitorPass[] }>('/api/visitor-passes');
  return (res.passes || []).map(mapPass);
}

export async function getVisitorPass(id: string): Promise<VisitorPass> {
  const res = await api.get<{ pass: ApiVisitorPass }>(`/api/visitor-passes/${encodeURIComponent(id)}`);
  return mapPass(res.pass);
}

export async function createVisitorPass(
  _hostUserId: string,
  payload: CreateVisitorPassPayload
): Promise<VisitorPass> {
  const vehiclePhoto = await imageUriToDataUrl(payload.vehiclePhotoUrl);
  const res = await api.post<{ pass: ApiVisitorPass }>('/api/visitor-passes', {
    visitorName: payload.visitorName,
    visitorPhone: payload.visitorPhone,
    purpose: payload.purpose,
    vehiclePlate: payload.vehiclePlate,
    vehicleType: payload.vehicleType,
    vehicleBrand: payload.vehicleBrand,
    vehicleModel: payload.vehicleModel,
    vehicleColor: payload.vehicleColor,
    vehiclePhoto,
    scheduledStart: payload.scheduledStart,
    scheduledEnd: payload.scheduledEnd,
    notes: payload.notes,
  });
  return mapPass(res.pass);
}
