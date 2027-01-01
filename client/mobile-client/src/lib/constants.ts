export const APP_NAME = 'GATEGUARD';

export const APPROVAL_STATUSES = [
  'PENDING_VERIFICATION',
  'PENDING_APPROVAL',
  'APPROVED',
  'REJECTED',
  'SUSPENDED',
] as const;

export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

export const VEHICLE_TYPES = [
  'Car',
  'Sedan',
  'Hatchback',
  'Crossover',
  'SUV',
  'MPV',
  'Pickup',
  'Pickup Truck',
  'Van',
  'Motorcycle',
  'Tricycle',
  'Bus',
  'Truck',
  'Jeepney',
  'Other',
] as const;

export type VehicleType = (typeof VEHICLE_TYPES)[number];

export const NOTIFICATION_TYPES = [
  'APPROVAL',
  'ENTRY_EXIT',
  'SECURITY',
  'VISITOR',
] as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[number];

export const PASS_STATUSES = [
  'PENDING',
  'UNDER_REVIEW',
  'APPROVED',
  'REJECTED',
  'USED',
  'EXPIRED',
] as const;

export type PassStatus = (typeof PASS_STATUSES)[number];

export const ACCESS_DIRECTIONS = ['ENTRY', 'EXIT'] as const;

export type AccessDirection = (typeof ACCESS_DIRECTIONS)[number];

export const ACCESS_RESULTS = ['GRANTED', 'DENIED'] as const;

export type AccessResult = (typeof ACCESS_RESULTS)[number];
