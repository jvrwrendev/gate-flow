import { randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from '../supabase.ts';
import { HttpError, isUuid, type AuthProfile } from './RequestAuth.ts';
import { deletePrivateImages, parseImageDataUrl, signedImageUrl, uploadPrivateImage } from './media.ts';

export type VisitorPassStatus = 'pending' | 'under_review' | 'approved' | 'rejected' | 'completed' | 'expired';
export type VisitorPassAction = 'review' | 'approve' | 'reject' | 'complete';

const VEHICLE_TYPES = new Set([
  'Car', 'Sedan', 'Hatchback', 'Crossover', 'SUV', 'MPV', 'Pickup', 'Pickup Truck',
  'Van', 'Motorcycle', 'Tricycle', 'Bus', 'Truck', 'Jeepney', 'Other',
]);

const VEHICLE_COLORS = new Set([
  'White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Yellow', 'Orange',
  'Brown', 'Beige', 'Gold', 'Purple', 'Maroon', 'Other',
]);

type VisitorPassRow = {
  id: string;
  reference: string;
  host_user_id: string;
  visitor_name: string;
  visitor_phone: string | null;
  purpose: string;
  vehicle_plate: string;
  vehicle_plate_normalized: string;
  vehicle_type: string;
  vehicle_brand: string | null;
  vehicle_model: string;
  vehicle_color: string;
  vehicle_photo_path: string;
  scheduled_start: string;
  scheduled_end: string;
  notes: string | null;
  status: VisitorPassStatus;
  review_notes: string | null;
  rejection_reason: string | null;
  requested_at: string;
  reviewed_by: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
};

type ProfileSummary = {
  id: string;
  email: string;
  full_name: string | null;
  contact_number: string | null;
};

export type VisitorPassDTO = {
  id: string;
  reference: string;
  hostUserId: string;
  hostName: string;
  hostEmail: string;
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
  notes: string | null;
  status: VisitorPassStatus;
  requestedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  reviewNotes: string | null;
  updatedAt: string;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function makeReference(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `VP-${date}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export function normalizeVisitorPhone(value: unknown): string | null {
  const raw = text(value);
  if (!raw) return null;
  const digits = raw.replace(/\D/g, '');
  const local = digits.replace(/^63/, '').replace(/^0/, '');
  if (!/^9\d{9}$/.test(local)) {
    throw new HttpError('Enter a valid PH mobile number (10 digits starting with 9).', 400);
  }
  return `+63${local}`;
}

export function parseVisitorDateTime(value: unknown, label: string): string {
  const raw = text(value);
  if (!raw) throw new HttpError(`${label} is required.`, 400);
  // Mobile date-time inputs are local wall-clock values; interpret them in the
  // app's configured timezone (Asia/Manila, UTC+8) instead of the server timezone.
  const localMatch = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}:\d{2})(?::(\d{2}))?$/.exec(raw);
  const normalized = localMatch
    ? `${localMatch[1]}T${localMatch[2]}:${localMatch[3] || '00'}+08:00`
    : raw;
  const date = new Date(normalized);
  if (Number.isNaN(date.getTime())) throw new HttpError(`${label} is not a valid date/time.`, 400);
  return date.toISOString();
}

function normalizePlateNumber(value: unknown): string {
  return text(value).replace(/\s+/g, ' ').toUpperCase();
}

function normalizedPlateKey(value: unknown): string {
  return normalizePlateNumber(value).replace(/[^A-Z0-9]/g, '');
}

export function validateVisitorPass(input: Record<string, unknown>) {
  const visitorName = text(input.visitorName);
  if (visitorName.length < 2) throw new HttpError('Visitor name is required.', 400);

  const visitorPhone = normalizeVisitorPhone(input.visitorPhone);

  const purpose = text(input.purpose);
  if (purpose.length < 3) throw new HttpError('Purpose of visit is required.', 400);

  const vehiclePlate = normalizePlateNumber(input.vehiclePlate);
  const vehiclePlateNormalized = normalizedPlateKey(vehiclePlate);
  if (vehiclePlateNormalized.length < 3 || vehiclePlateNormalized.length > 10) {
    throw new HttpError('Plate number is required (3–10 letters/numbers).', 400);
  }

  const vehicleType = text(input.vehicleType);
  if (!VEHICLE_TYPES.has(vehicleType)) throw new HttpError('Please select a valid vehicle type.', 400);

  const vehicleBrand = text(input.vehicleBrand);
  if (!vehicleBrand) throw new HttpError('Vehicle brand is required.', 400);

  const vehicleModel = text(input.vehicleModel);
  if (!vehicleModel) throw new HttpError('Vehicle model is required.', 400);

  const vehicleColor = text(input.vehicleColor);
  if (!VEHICLE_COLORS.has(vehicleColor)) throw new HttpError('Please select a valid vehicle color.', 400);

  const scheduledStart = parseVisitorDateTime(input.scheduledStart, 'Start date/time');
  const scheduledEnd = parseVisitorDateTime(input.scheduledEnd, 'End date/time');
  if (new Date(scheduledEnd).getTime() <= new Date(scheduledStart).getTime()) {
    throw new HttpError('End time must be after start time.', 400);
  }

  const notes = text(input.notes) || null;

  return {
    visitorName,
    visitorPhone,
    purpose,
    vehiclePlate,
    vehiclePlateNormalized,
    vehicleType,
    vehicleBrand,
    vehicleModel,
    vehicleColor,
    scheduledStart,
    scheduledEnd,
    notes,
  };
}

async function profilesByIds(ids: string[]): Promise<Map<string, ProfileSummary>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map = new Map<string, ProfileSummary>();
  if (!unique.length) return map;
  const { data, error } = await (getSupabaseAdmin().from('profiles') as any)
    .select('id,email,full_name,contact_number')
    .in('id', unique);
  if (error) throw new HttpError(error.message, 500);
  for (const row of (data || []) as ProfileSummary[]) map.set(row.id, row);
  return map;
}

async function mapPass(row: VisitorPassRow, host?: ProfileSummary): Promise<VisitorPassDTO> {
  return {
    id: row.id,
    reference: row.reference,
    hostUserId: row.host_user_id,
    hostName: host?.full_name?.trim() || host?.email || 'Unknown host',
    hostEmail: host?.email || '',
    visitorName: row.visitor_name,
    visitorPhone: row.visitor_phone,
    purpose: row.purpose,
    vehiclePlate: row.vehicle_plate,
    vehicleType: row.vehicle_type,
    vehicleBrand: row.vehicle_brand || '',
    vehicleModel: row.vehicle_model,
    vehicleColor: row.vehicle_color,
    vehiclePhotoUrl: await signedImageUrl(row.vehicle_photo_path),
    scheduledStart: row.scheduled_start,
    scheduledEnd: row.scheduled_end,
    notes: row.notes,
    status: row.status,
    requestedAt: row.requested_at,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    rejectionReason: row.rejection_reason,
    reviewNotes: row.review_notes,
    updatedAt: row.updated_at,
  };
}

async function enrichRows(rows: VisitorPassRow[]): Promise<VisitorPassDTO[]> {
  const hosts = await profilesByIds(rows.map((row) => row.host_user_id));
  return Promise.all(rows.map((row) => mapPass(row, hosts.get(row.host_user_id))));
}

async function expireOverduePasses(): Promise<void> {
  const now = new Date().toISOString();
  await (getSupabaseAdmin().from('visitor_passes') as any)
    .update({ status: 'expired', updated_at: now })
    .eq('status', 'approved')
    .lt('scheduled_end', now);
}

async function getPassRow(id: string): Promise<VisitorPassRow> {
  if (!isUuid(id)) throw new HttpError('Visitor pass not found.', 404);
  const { data, error } = await (getSupabaseAdmin().from('visitor_passes') as any)
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(error.message, 500);
  if (!data) throw new HttpError('Visitor pass not found.', 404);
  return data as VisitorPassRow;
}

async function getPassDTO(id: string): Promise<VisitorPassDTO> {
  const row = await getPassRow(id);
  const hosts = await profilesByIds([row.host_user_id]);
  return mapPass(row, hosts.get(row.host_user_id));
}

export async function listOwnVisitorPasses(hostUserId: string): Promise<VisitorPassDTO[]> {
  await expireOverduePasses();
  const { data, error } = await (getSupabaseAdmin().from('visitor_passes') as any)
    .select('*')
    .eq('host_user_id', hostUserId)
    .order('requested_at', { ascending: false });
  if (error) throw new HttpError(error.message, 500);
  return enrichRows((data || []) as VisitorPassRow[]);
}

export async function getOwnVisitorPass(id: string, hostUserId: string): Promise<VisitorPassDTO> {
  await expireOverduePasses();
  const row = await getPassRow(id);
  if (row.host_user_id !== hostUserId) throw new HttpError('You do not have access to this visitor pass.', 403);
  const hosts = await profilesByIds([row.host_user_id]);
  return mapPass(row, hosts.get(row.host_user_id));
}

export async function createOwnVisitorPass(hostUserId: string, input: Record<string, unknown>): Promise<VisitorPassDTO> {
  const fields = validateVisitorPass(input);
  const vehiclePhoto = parseImageDataUrl(input.vehiclePhoto, 'Vehicle image');
  const photoPath = await uploadPrivateImage(hostUserId, 'visitor-passes', vehiclePhoto);

  const now = new Date().toISOString();
  const { data, error } = await (getSupabaseAdmin().from('visitor_passes') as any)
    .insert({
      reference: makeReference(),
      host_user_id: hostUserId,
      visitor_name: fields.visitorName,
      visitor_phone: fields.visitorPhone,
      purpose: fields.purpose,
      vehicle_plate: fields.vehiclePlate,
      vehicle_plate_normalized: fields.vehiclePlateNormalized,
      vehicle_type: fields.vehicleType,
      vehicle_brand: fields.vehicleBrand,
      vehicle_model: fields.vehicleModel,
      vehicle_color: fields.vehicleColor,
      vehicle_photo_path: photoPath,
      scheduled_start: fields.scheduledStart,
      scheduled_end: fields.scheduledEnd,
      notes: fields.notes,
      status: 'pending',
      requested_at: now,
      updated_at: now,
    })
    .select('*')
    .single();

  if (error) {
    await deletePrivateImages([photoPath]);
    throw new HttpError(error.message, 500);
  }
  return getPassDTO((data as VisitorPassRow).id);
}

export async function listAdminVisitorPasses(search = ''): Promise<VisitorPassDTO[]> {
  await expireOverduePasses();
  const { data, error } = await (getSupabaseAdmin().from('visitor_passes') as any)
    .select('*')
    .order('requested_at', { ascending: false });
  if (error) throw new HttpError(error.message, 500);
  let passes = await enrichRows((data || []) as VisitorPassRow[]);
  const q = search.trim().toLowerCase();
  if (q) {
    passes = passes.filter((pass) =>
      pass.reference.toLowerCase().includes(q) ||
      pass.visitorName.toLowerCase().includes(q) ||
      pass.vehiclePlate.toLowerCase().includes(q) ||
      pass.hostName.toLowerCase().includes(q)
    );
  }
  return passes;
}

export async function getAdminVisitorPass(id: string): Promise<VisitorPassDTO> {
  await expireOverduePasses();
  return getPassDTO(id);
}

export async function applyVisitorPassAction(
  id: string,
  action: VisitorPassAction,
  actor: AuthProfile,
  note?: unknown
): Promise<VisitorPassDTO> {
  const existing = await getPassRow(id);
  const reviewNote = text(note);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };

  if (action === 'review') {
    if (existing.status !== 'pending') {
      throw new HttpError('Only pending visitor passes can be marked under review.', 409);
    }
    patch.status = 'under_review';
    patch.review_notes = reviewNote || existing.review_notes;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (action === 'approve') {
    if (!['pending', 'under_review'].includes(existing.status)) {
      throw new HttpError('Only pending or under-review visitor passes can be approved.', 409);
    }
    patch.status = 'approved';
    patch.review_notes = reviewNote || existing.review_notes;
    patch.rejection_reason = null;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (action === 'reject') {
    if (!['pending', 'under_review'].includes(existing.status)) {
      throw new HttpError('Only pending or under-review visitor passes can be rejected.', 409);
    }
    if (reviewNote.length < 2) throw new HttpError('A rejection reason is required.', 400);
    patch.status = 'rejected';
    patch.rejection_reason = reviewNote;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (action === 'complete') {
    if (existing.status !== 'approved') {
      throw new HttpError('Only approved visitor passes can be marked completed.', 409);
    }
    patch.status = 'completed';
    patch.review_notes = reviewNote || existing.review_notes;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else {
    throw new HttpError('Unsupported visitor pass action.', 400);
  }

  const { error } = await (getSupabaseAdmin().from('visitor_passes') as any).update(patch).eq('id', id);
  if (error) throw new HttpError(error.message, 500);
  return getPassDTO(id);
}
