export type Status = 'Active' | 'Inactive' | 'Online' | 'Offline'
export type VehicleType =
  | 'Car'
  | 'Sedan'
  | 'Hatchback'
  | 'Crossover'
  | 'SUV'
  | 'MPV'
  | 'Pickup'
  | 'Pickup Truck'
  | 'Van'
  | 'Motorcycle'
  | 'Tricycle'
  | 'Bus'
  | 'Truck'
  | 'Jeepney'
  | 'Other'
export type VehicleColor =
  | 'White'
  | 'Black'
  | 'Silver'
  | 'Gray'
  | 'Red'
  | 'Blue'
  | 'Green'
  | 'Yellow'
  | 'Orange'
  | 'Brown'
  | 'Beige'
  | 'Gold'
  | 'Purple'
  | 'Maroon'
  | 'Other'
export type AccessDecision = 'AUTHORIZED' | 'DENIED' | 'NEEDS REVIEW'
export type UserRole = 'Super Admin' | 'System Admin' | 'Security Personnel' | 'Gate Operator' | 'Viewer'
export type Permission =
  | 'dashboard:view'
  | 'monitoring:view'
  | 'vehicles:view' | 'vehicles:manage'
  | 'applications:view' | 'applications:manage' | 'applications:verify' | 'applications:approve' | 'applications:reject'
  | 'visitorApplications:view' | 'visitorApplications:manage' | 'visitorApplications:verify' | 'visitorApplications:approve' | 'visitorApplications:reject'
  | 'owners:view' | 'owners:manage'
  | 'gates:view' | 'gates:manage' | 'gateControl:operate' | 'gateControl:manualEntry'
  | 'cameras:view' | 'cameras:manage'
  | 'accessRules:view' | 'accessRules:manage'
  | 'models:view' | 'models:manage'
  | 'recognitionLogs:view'
  | 'reports:view'
  | 'incidents:view' | 'incidents:manage' | 'incidents:report'
  | 'auditLogs:view'
  | 'users:view' | 'users:manage' | 'users:assignRoles'
  | 'roles:view' | 'roles:manage'
  | 'settings:view' | 'settings:manage'
  | 'profile:view'

export interface Vehicle {
  id: string; plate: string; ownerId: string; ownerName: string; contact: string
  type: VehicleType; brand: string; model: string; color: VehicleColor; registrationDate: string
  photoUrl?: string
  status: 'Authorized' | 'Pending' | 'Suspended' | 'Denied'
}
export interface Owner {
  id: string; name: string; email: string; phone: string; address: string
  joined: string; status: 'Active' | 'Inactive'
}
export type VehicleApplicationStatus = 'Pending Verification' | 'Pending Approval' | 'Approved' | 'Rejected'

export interface Application {
  id: string; reference: string; ownerId: string; ownerName: string; email: string; phone: string
  plate: string; type: VehicleType; brand: string; model: string; color: VehicleColor; submitted: string
  photoUrl?: string
  status: VehicleApplicationStatus; remarks: string; purpose: string
  verifiedAt?: string; verifiedBy?: string
  approvedAt?: string; approvedBy?: string
  rejectedAt?: string; rejectedBy?: string; rejectionReason?: string
}

export type VisitorApplicationStatus = 'Pending' | 'Under Review' | 'Approved' | 'Rejected' | 'Completed' | 'Expired'

export interface VisitorApplicationTimelineEvent {
  id: string
  status: VisitorApplicationStatus | 'Submitted'
  label: string
  description: string
  timestamp: string
  actor: string
}

export interface VisitorApplication {
  id: string
  reference: string
  passReference?: string
  visitorName: string
  visitorEmail?: string
  visitorPhone?: string
  requestedById: string
  requestedByName: string
  requestedByEmail: string
  vehiclePlate: string
  vehicleType: VehicleType
  vehicleModel?: string
  vehicleColor?: VehicleColor
  vehiclePhotoUrl?: string
  purpose: string
  visitStart: string
  visitEnd: string
  submittedAt: string
  reviewedAt?: string
  approvedAt?: string
  rejectedAt?: string
  completedAt?: string
  expiredAt?: string
  status: VisitorApplicationStatus
  remarks: string
  rejectionReason?: string
  qrCodeValue?: string
  gateAccess: 'QR' | 'Plate' | 'QR + Plate'
  entryRecordedAt?: string
  exitRecordedAt?: string
  currentlyInside?: boolean
  timeline: VisitorApplicationTimelineEvent[]
}
export type GateSafetySensorStatus = 'Clear' | 'Vehicle Detected' | 'Fault'

export interface Gate {
  id: string; name: string; location: string; cameraId: string; controllerId?: string
  status: 'Online' | 'Offline'; barrier: 'OPEN' | 'CLOSED'; mode: 'AUTOMATIC' | 'MANUAL'
  entriesToday: number; lastActivity: string
  vehiclePresenceDetected: boolean
  safetySensorStatus: GateSafetySensorStatus
  lastSensorUpdate: string
}
export interface Camera {
  id: string; name: string; location: string; gateId: string
  sourceType: string; sourceUrl: string; enabled: boolean
  status: 'Online' | 'Offline'; lastConnection: string; lastError?: string | null
}
export interface AccessRule {
  id: string; name: string; vehicleId: string; gateId: string; days: string[]
  startTime: string; endTime: string; expires: string; active: boolean; autoApproval: boolean
}
export interface RecognitionLog {
  id: string; timestamp: string; plate: string; type: VehicleType; color: VehicleColor
  confidence: number; cameraId: string; gateId: string; decision: AccessDecision; reason: string
}
export interface AIModel {
  id: string; category: 'Vehicle Detection' | 'License Plate Recognition' | 'Vehicle Classification' | 'Vehicle Color Recognition'
  name: string; version: string; status: 'Active' | 'Inactive'; accuracy: number | null
  lastUpdated: string; size: string; description: string; metricLabel: string
  provider?: string; workspace?: string | null; supportedClasses?: string | null
}
export interface Incident {
  id: string; type: string; severity: 'Critical' | 'High' | 'Medium' | 'Low'
  timestamp: string; gateId: string; description: string; status: 'Open' | 'Investigating' | 'Resolved'; remarks: string
}
export interface AdminUser {
  id: string; name: string; email: string; contactNumber: string; password?: string
  role: UserRole
  status: 'Active' | 'Inactive'; lastLogin: string; createdAt: string; forcePasswordChange?: boolean
}
export interface AuditLog {
  id: string; timestamp: string; admin: string; action: string; module: string; details: string; ipAddress: string
  actorId?: string; actorRole?: UserRole; result?: 'Success' | 'Failed'; targetId?: string
}
export interface SystemSettings {
  platformName: string; timezone: string; dateFormat: string; timeFormat: '12-hour' | '24-hour'
  confidenceThreshold: number; automaticGates: boolean; emailNotifications: boolean
  pushNotifications: boolean; incidentAlerts: boolean; reviewThreshold: number
}
export interface AppNotification {
  id: string; title: string; description: string; timestamp: string; read: boolean; severity: 'info' | 'warning' | 'critical'
}
export interface AppData {
  rbacVersion?: number
  vehicles: Vehicle[]; owners: Owner[]; applications: Application[]; visitorApplications: VisitorApplication[]; gates: Gate[]; cameras: Camera[]
  accessRules: AccessRule[]; recognitionLogs: RecognitionLog[]; models: AIModel[]; incidents: Incident[]
  admins: AdminUser[]; auditLogs: AuditLog[]; notifications: AppNotification[]; settings: SystemSettings
  rolePermissions: Record<UserRole, Permission[]>
}
export interface SelectOption { value: string; label: string }
