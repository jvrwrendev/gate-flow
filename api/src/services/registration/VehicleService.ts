import { randomBytes } from 'node:crypto';
import { getSupabaseAdmin } from '../supabase.ts';
import { HttpError, isUuid, type AuthProfile } from './RequestAuth.ts';
import {
  deletePrivateImages,
  isUniqueViolation,
  parseImageDataUrl,
  signedImageUrl,
  uploadPrivateImage,
} from './media.ts';

export type VehicleStatus =
  | 'pending_verification'
  | 'pending_approval'
  | 'approved'
  | 'rejected'
  | 'suspended';

export type VehicleAction = 'verify' | 'approve' | 'reject' | 'suspend' | 'restore';

const VEHICLE_TYPES = new Set([
  'Car', 'Sedan', 'Hatchback', 'Crossover', 'SUV', 'MPV', 'Pickup', 'Pickup Truck',
  'Van', 'Motorcycle', 'Tricycle', 'Bus', 'Truck', 'Jeepney', 'Other',
]);

const VEHICLE_COLORS = new Set([
  'White', 'Black', 'Silver', 'Gray', 'Red', 'Blue', 'Green', 'Yellow', 'Orange',
  'Brown', 'Beige', 'Gold', 'Purple', 'Maroon', 'Other',
]);

type VehicleRow = {
  id: string;
  reference: string;
  owner_id: string;
  plate_number: string;
  plate_normalized: string;
  type: string;
  brand: string;
  model: string;
  color: string;
  photo_path: string | null;
  status: VehicleStatus;
  rejection_reason: string | null;
  review_notes: string | null;
  submitted_at: string;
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

export type VehicleDTO = {
  id: string;
  reference: string;
  ownerId: string;
  ownerName: string;
  ownerEmail: string;
  ownerPhone: string;
  plateNumber: string;
  type: string;
  brand: string;
  model: string;
  color: string;
  photoUrl: string | null;
  status: VehicleStatus;
  submittedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
  rejectionReason: string | null;
  reviewNotes: string | null;
  createdAt: string;
  updatedAt: string;
};

export type OwnerDTO = {
  id: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
};

export type VehicleFields = {
  plateNumber: string;
  plateNormalized: string;
  type: string;
  brand: string;
  model: string;
  color: string;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function makeReference(): string {
  const date = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  return `VA-${date}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export function normalizePlateNumber(value: unknown): string {
  return text(value).replace(/\s+/g, ' ').toUpperCase();
}

export function normalizedPlateKey(value: unknown): string {
  return normalizePlateNumber(value).replace(/[^A-Z0-9]/g, '');
}

export function validateVehicleFields(input: Record<string, unknown>): VehicleFields {
  const plateNumber = normalizePlateNumber(input.plateNumber);
  const plateNormalized = normalizedPlateKey(plateNumber);
  if (plateNormalized.length < 3 || plateNormalized.length > 10) {
    throw new HttpError('Plate number is required (3–10 letters/numbers).', 400);
  }

  const type = text(input.type);
  if (!VEHICLE_TYPES.has(type)) throw new HttpError('Please select a valid vehicle type.', 400);

  const brand = text(input.brand);
  if (brand.length < 1) throw new HttpError('Brand is required.', 400);

  const model = text(input.model);
  if (model.length < 1) throw new HttpError('Model is required.', 400);

  const color = text(input.color);
  if (!VEHICLE_COLORS.has(color)) throw new HttpError('Please select a valid vehicle color.', 400);

  return { plateNumber, plateNormalized, type, brand, model, color };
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

async function mapVehicle(row: VehicleRow, owner?: ProfileSummary): Promise<VehicleDTO> {
  return {
    id: row.id,
    reference: row.reference,
    ownerId: row.owner_id,
    ownerName: owner?.full_name?.trim() || owner?.email || 'Unknown owner',
    ownerEmail: owner?.email || '',
    ownerPhone: owner?.contact_number || '',
    plateNumber: row.plate_number,
    type: row.type,
    brand: row.brand,
    model: row.model,
    color: row.color,
    photoUrl: await signedImageUrl(row.photo_path),
    status: row.status,
    submittedAt: row.submitted_at,
    reviewedAt: row.reviewed_at,
    reviewedBy: row.reviewed_by,
    rejectionReason: row.rejection_reason,
    reviewNotes: row.review_notes,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

async function enrichRows(rows: VehicleRow[]): Promise<VehicleDTO[]> {
  const profiles = await profilesByIds(rows.map((row) => row.owner_id));
  return Promise.all(rows.map((row) => mapVehicle(row, profiles.get(row.owner_id))));
}

async function getVehicleRow(id: string): Promise<VehicleRow> {
  if (!isUuid(id)) throw new HttpError('Vehicle not found.', 404);
  const { data, error } = await (getSupabaseAdmin().from('vehicles') as any)
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw new HttpError(error.message, 500);
  if (!data) throw new HttpError('Vehicle not found.', 404);
  return data as VehicleRow;
}

async function getVehicleDTO(id: string): Promise<VehicleDTO> {
  const row = await getVehicleRow(id);
  const profiles = await profilesByIds([row.owner_id]);
  return mapVehicle(row, profiles.get(row.owner_id));
}

export async function listOwnVehicles(ownerId: string): Promise<VehicleDTO[]> {
  const { data, error } = await (getSupabaseAdmin().from('vehicles') as any)
    .select('*')
    .eq('owner_id', ownerId)
    .order('submitted_at', { ascending: false });
  if (error) throw new HttpError(error.message, 500);
  return enrichRows((data || []) as VehicleRow[]);
}

export async function getOwnVehicle(id: string, ownerId: string): Promise<VehicleDTO> {
  const row = await getVehicleRow(id);
  if (row.owner_id !== ownerId) throw new HttpError('You do not have access to this vehicle.', 403);
  const profiles = await profilesByIds([row.owner_id]);
  return mapVehicle(row, profiles.get(row.owner_id));
}

export async function createOwnVehicle(ownerId: string, input: Record<string, unknown>): Promise<VehicleDTO> {
  const fields = validateVehicleFields(input);
  let uploadedPath: string | null = null;
  if (input.photo !== undefined && input.photo !== null && input.photo !== '') {
    uploadedPath = await uploadPrivateImage(ownerId, 'vehicles', parseImageDataUrl(input.photo, 'Vehicle image'));
  }

  const { data, error } = await (getSupabaseAdmin().from('vehicles') as any)
    .insert({
      reference: makeReference(),
      owner_id: ownerId,
      plate_number: fields.plateNumber,
      plate_normalized: fields.plateNormalized,
      type: fields.type,
      brand: fields.brand,
      model: fields.model,
      color: fields.color,
      photo_path: uploadedPath,
      status: 'pending_verification',
      submitted_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .select('*')
    .single();

  if (error) {
    await deletePrivateImages([uploadedPath]);
    if (isUniqueViolation(error)) {
      throw new HttpError('A vehicle with this plate number is already registered.', 409);
    }
    throw new HttpError(error.message, 500);
  }
  return getVehicleDTO((data as VehicleRow).id);
}

export async function updateOwnVehicle(id: string, ownerId: string, input: Record<string, unknown>): Promise<VehicleDTO> {
  const existing = await getVehicleRow(id);
  if (existing.owner_id !== ownerId) throw new HttpError('You do not have access to this vehicle.', 403);
  if (!['pending_verification', 'rejected'].includes(existing.status)) {
    throw new HttpError('This vehicle can no longer be edited.', 409);
  }

  const fields = validateVehicleFields(input);
  let uploadedPath: string | null = null;
  if (input.photo !== undefined && input.photo !== null && input.photo !== '') {
    uploadedPath = await uploadPrivateImage(ownerId, 'vehicles', parseImageDataUrl(input.photo, 'Vehicle image'));
  }

  const now = new Date().toISOString();
  const resubmitting = existing.status === 'rejected';
  const { error } = await (getSupabaseAdmin().from('vehicles') as any)
    .update({
      plate_number: fields.plateNumber,
      plate_normalized: fields.plateNormalized,
      type: fields.type,
      brand: fields.brand,
      model: fields.model,
      color: fields.color,
      ...(uploadedPath ? { photo_path: uploadedPath } : {}),
      ...(resubmitting
        ? {
            status: 'pending_verification',
            rejection_reason: null,
            review_notes: null,
            reviewed_by: null,
            reviewed_at: null,
            submitted_at: now,
          }
        : {}),
      updated_at: now,
    })
    .eq('id', id);

  if (error) {
    await deletePrivateImages([uploadedPath]);
    if (isUniqueViolation(error)) {
      throw new HttpError('A vehicle with this plate number is already registered.', 409);
    }
    throw new HttpError(error.message, 500);
  }

  if (uploadedPath && existing.photo_path) await deletePrivateImages([existing.photo_path]);
  return getVehicleDTO(id);
}

export type AdminVehicleListOptions = {
  scope?: 'all' | 'registered' | 'applications';
  status?: string;
  search?: string;
};

export async function listAdminVehicles(options: AdminVehicleListOptions = {}): Promise<VehicleDTO[]> {
  let query: any = getSupabaseAdmin().from('vehicles').select('*').order('submitted_at', { ascending: false });
  if (options.status) query = query.eq('status', options.status);
  if (options.scope === 'registered') query = query.in('status', ['approved', 'suspended']);
  if (options.scope === 'applications') {
    query = query.in('status', ['pending_verification', 'pending_approval', 'approved', 'rejected']);
  }
  const { data, error } = await query;
  if (error) throw new HttpError(error.message, 500);
  let rows = (data || []) as VehicleRow[];
  const search = (options.search || '').trim().toLowerCase();
  if (search) {
    rows = rows.filter((row) =>
      row.plate_number.toLowerCase().includes(search) ||
      row.reference.toLowerCase().includes(search)
    );
  }
  return enrichRows(rows);
}

export async function getAdminVehicle(id: string): Promise<VehicleDTO> {
  return getVehicleDTO(id);
}

async function requireActiveOwner(ownerId: string): Promise<ProfileSummary> {
  if (!ownerId) throw new HttpError('Please select a vehicle owner.', 400);
  const profiles = await profilesByIds([ownerId]);
  const profile = profiles.get(ownerId);
  if (!profile) throw new HttpError('The selected owner was not found.', 404);
  const { data, error } = await (getSupabaseAdmin().from('profiles') as any)
    .select('id,status,role')
    .eq('id', ownerId)
    .maybeSingle();
  if (error) throw new HttpError(error.message, 500);
  if (!data || data.status !== 'Active') throw new HttpError('The selected owner is not active.', 400);
  return profile;
}

export async function createAdminVehicle(input: Record<string, unknown>): Promise<VehicleDTO> {
  const ownerId = text(input.ownerId);
  await requireActiveOwner(ownerId);
  const fields = validateVehicleFields(input);
  const status: VehicleStatus = text(input.status) === 'pending_verification' ? 'pending_verification' : 'approved';

  let uploadedPath: string | null = null;
  if (input.photo !== undefined && input.photo !== null && input.photo !== '') {
    uploadedPath = await uploadPrivateImage(ownerId, 'vehicles', parseImageDataUrl(input.photo, 'Vehicle image'));
  }

  const now = new Date().toISOString();
  const { data, error } = await (getSupabaseAdmin().from('vehicles') as any)
    .insert({
      reference: makeReference(),
      owner_id: ownerId,
      plate_number: fields.plateNumber,
      plate_normalized: fields.plateNormalized,
      type: fields.type,
      brand: fields.brand,
      model: fields.model,
      color: fields.color,
      photo_path: uploadedPath,
      status,
      submitted_at: now,
      updated_at: now,
    })
    .select('*')
    .single();

  if (error) {
    await deletePrivateImages([uploadedPath]);
    if (isUniqueViolation(error)) {
      throw new HttpError('A vehicle with this plate number is already registered.', 409);
    }
    throw new HttpError(error.message, 500);
  }
  return getVehicleDTO((data as VehicleRow).id);
}

export async function updateAdminVehicle(id: string, input: Record<string, unknown>): Promise<VehicleDTO> {
  const existing = await getVehicleRow(id);
  const fields = validateVehicleFields(input);
  let ownerId = existing.owner_id;
  if (typeof input.ownerId === 'string' && input.ownerId.trim() && input.ownerId.trim() !== existing.owner_id) {
    ownerId = input.ownerId.trim();
    await requireActiveOwner(ownerId);
  }

  let uploadedPath: string | null = null;
  if (input.photo !== undefined && input.photo !== null && input.photo !== '') {
    uploadedPath = await uploadPrivateImage(ownerId, 'vehicles', parseImageDataUrl(input.photo, 'Vehicle image'));
  }

  const { error } = await (getSupabaseAdmin().from('vehicles') as any)
    .update({
      owner_id: ownerId,
      plate_number: fields.plateNumber,
      plate_normalized: fields.plateNormalized,
      type: fields.type,
      brand: fields.brand,
      model: fields.model,
      color: fields.color,
      ...(uploadedPath ? { photo_path: uploadedPath } : {}),
      updated_at: new Date().toISOString(),
    })
    .eq('id', id);

  if (error) {
    await deletePrivateImages([uploadedPath]);
    if (isUniqueViolation(error)) {
      throw new HttpError('A vehicle with this plate number is already registered.', 409);
    }
    throw new HttpError(error.message, 500);
  }

  if (uploadedPath && existing.photo_path) await deletePrivateImages([existing.photo_path]);
  return getVehicleDTO(id);
}

export async function deleteAdminVehicle(id: string): Promise<void> {
  const existing = await getVehicleRow(id);
  const { error } = await (getSupabaseAdmin().from('vehicles') as any).delete().eq('id', id);
  if (error) throw new HttpError(error.message, 500);
  if (existing.photo_path) await deletePrivateImages([existing.photo_path]);
}

export async function applyVehicleAction(
  id: string,
  action: VehicleAction,
  actor: AuthProfile,
  note?: unknown
): Promise<VehicleDTO> {
  const existing = await getVehicleRow(id);
  const reviewNote = text(note);
  const now = new Date().toISOString();
  const patch: Record<string, unknown> = { updated_at: now };

  if (action === 'verify') {
    if (existing.status !== 'pending_verification') {
      throw new HttpError('Only vehicles pending verification can be verified.', 409);
    }
    patch.status = 'pending_approval';
    patch.review_notes = reviewNote || existing.review_notes;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (action === 'approve') {
    if (existing.status !== 'pending_approval') {
      throw new HttpError('Only vehicles pending approval can be approved.', 409);
    }
    patch.status = 'approved';
    patch.review_notes = reviewNote || existing.review_notes;
    patch.rejection_reason = null;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (action === 'reject') {
    if (!['pending_verification', 'pending_approval'].includes(existing.status)) {
      throw new HttpError('Only pending vehicles can be rejected.', 409);
    }
    if (reviewNote.length < 2) throw new HttpError('A rejection reason is required.', 400);
    patch.status = 'rejected';
    patch.rejection_reason = reviewNote;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (action === 'suspend') {
    if (existing.status !== 'approved') throw new HttpError('Only approved vehicles can be suspended.', 409);
    patch.status = 'suspended';
    patch.rejection_reason = reviewNote || 'Vehicle access was suspended by an administrator.';
    patch.review_notes = reviewNote || existing.review_notes;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else if (action === 'restore') {
    if (existing.status !== 'suspended') throw new HttpError('Only suspended vehicles can be restored.', 409);
    patch.status = 'approved';
    patch.rejection_reason = null;
    patch.reviewed_by = actor.id;
    patch.reviewed_at = now;
  } else {
    throw new HttpError('Unsupported vehicle action.', 400);
  }

  const { error } = await (getSupabaseAdmin().from('vehicles') as any).update(patch).eq('id', id);
  if (error) throw new HttpError(error.message, 500);
  return getVehicleDTO(id);
}

export async function listOwners(): Promise<OwnerDTO[]> {
  const client = getSupabaseAdmin();
  const { data, error } = await (client.from('profiles') as any)
    .select('id,full_name,email,contact_number,created_at')
    .eq('status', 'Active')
    .eq('role', 'Viewer')
    .order('created_at', { ascending: false });
  if (error) throw new HttpError(error.message, 500);
  const rows = (data || []) as Array<{
    id: string;
    full_name: string | null;
    email: string;
    contact_number: string | null;
    created_at: string;
  }>;
  return rows.map((row) => ({
    id: row.id,
    name: row.full_name?.trim() || row.email,
    email: row.email,
    phone: row.contact_number || '',
    createdAt: row.created_at,
  }));
}
