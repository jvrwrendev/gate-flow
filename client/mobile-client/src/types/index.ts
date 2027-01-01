import {
  type ApprovalStatus,
  type VehicleType,
  type NotificationType,
  type PassStatus,
  type AccessDirection,
  type AccessResult,
} from '@/src/lib/constants';
import type { RegistrationVehicleType } from '@/src/data/vehicleCatalog';

export type { ApprovalStatus, VehicleType, NotificationType, PassStatus, AccessDirection, AccessResult };

export type MobileRole = 'Mobile User';

export interface User {
  id: string;
  email: string;
  name: string;
  phone: string;
  avatarUrl?: string;
  unit?: string;
  gender?: Gender;
  idType?: IdType;
  idFrontImageUrl?: string;
  idBackImageUrl?: string;
  verificationStatus?: 'pending' | 'approved' | 'rejected' | 'suspended';
  rejectionReason?: string;
  role: MobileRole;
  notificationPrefs: NotificationPreferences;
}

export type UpdateUserPayload = {
  name?: string;
  phone?: string;
  gender?: Gender;
  unit?: string;
  profileImageUri?: string;
  notificationPrefs?: NotificationPreferences;
};

export interface NotificationPreferences {
  approvals: boolean;
  entryExit: boolean;
  security: boolean;
  visitorUpdates: boolean;
  emailDigest: boolean;
}

export interface Vehicle {
  id: string;
  ownerId: string;
  plateNumber: string;
  type: VehicleType;
  brand: string;
  model: string;
  color: string;
  photoUrl?: string;
  status: ApprovalStatus;
  submittedAt: string;
  reviewedAt?: string;
  rejectionReason?: string;
}

export interface ApprovalStep {
  status: ApprovalStatus;
  label: string;
  description: string;
  timestamp?: string;
}

export interface VisitorPass {
  id: string;
  hostUserId: string;
  visitorName: string;
  visitorPhone?: string;
  purpose: string;
  vehiclePlate: string;
  vehicleType: RegistrationVehicleType;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleColor: string;
  vehiclePhotoUrl: string;
  scheduledStart: string;
  scheduledEnd: string;
  status: PassStatus;
  requestedAt: string;
  reviewedAt?: string;
  notes?: string;
}

export interface AccessLog {
  id: string;
  vehicleId?: string;
  plateNumber: string;
  direction: AccessDirection;
  timestamp: string;
  gate: string;
  result: AccessResult;
  notes?: string;
}

export interface Notification {
  id: string;
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  timestamp: string;
  read: boolean;
  relatedId?: string;
}

export interface AuthSession {
  user: User;
  token: string;
}

export type LoginPayload = {
  email: string;
  password: string;
  rememberMe?: boolean;
};

export type Gender = 'Male' | 'Female' | 'Other' | 'Prefer not to say';
export type IdType = 'national_id' | 'drivers_license' | 'other_valid_id';

export type RegisterPayload = {
  name: string;
  email: string;
  phone: string;
  gender: Gender;
  idType: IdType;
  profileImageUri: string;
  idImageUri: string;
  idBackImageUri: string;
  password: string;
};

export type RegisterResult = {
  status: 'pending_review' | 'signed_in';
  email: string;
  message: string;
};

export type CreateVehiclePayload = {
  plateNumber: string;
  type: VehicleType | RegistrationVehicleType;
  brand: string;
  model: string;
  color: string;
  photoUrl?: string;
};

export type CreateVisitorPassPayload = {
  visitorName: string;
  visitorPhone?: string;
  purpose: string;
  vehiclePlate: string;
  vehicleType: RegistrationVehicleType;
  vehicleBrand: string;
  vehicleModel: string;
  vehicleColor: string;
  vehiclePhotoUrl: string;
  scheduledStart: string;
  scheduledEnd: string;
  notes?: string;
};
