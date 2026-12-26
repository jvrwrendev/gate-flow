import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AIModel, AppData, Camera, Gate, SystemSettings } from '@/types'
import { SESSION_EVENT, clearSession, getCurrentSessionUser, getSession, setSession } from '@/auth/session'
import { DEFAULT_ROLE_PERMISSIONS } from '@/auth/permissions'
import { detectionApi, type AiModelRow, type CameraRuntime } from '@/services/detectionApi'
import { supabase } from '@/services/supabase'
import { fetchProfiles, signOutSupabase } from '@/services/users'

const LEGACY_STORAGE_KEYS = ['gatevision.dashboard.v1', 'gatevision.dashboard.v2']
const RBAC_VERSION = 2

const DEFAULT_SETTINGS: SystemSettings = {
  platformName: 'GATEGUARD',
  timezone: 'Asia/Manila',
  dateFormat: 'MMM dd, yyyy',
  timeFormat: '12-hour',
  confidenceThreshold: 85,
  automaticGates: true,
  emailNotifications: false,
  pushNotifications: true,
  incidentAlerts: true,
  reviewThreshold: 70,
}

function createEmptyData(): AppData {
  return {
    rbacVersion: RBAC_VERSION,
    vehicles: [],
    owners: [],
    applications: [],
    visitorApplications: [],
    gates: [],
    cameras: [],
    accessRules: [],
    recognitionLogs: [],
    models: [],
    incidents: [],
    admins: [],
    auditLogs: [],
    notifications: [],
    settings: { ...DEFAULT_SETTINGS },
    rolePermissions: structuredClone(DEFAULT_ROLE_PERMISSIONS),
  }
}

function purgeLegacyStorage() {
  try {
    for (const key of LEGACY_STORAGE_KEYS) localStorage.removeItem(key)
  } catch {
    // Storage may be unavailable in restricted browser contexts.
  }
}

export function gateFromApi(row: any): Gate {
  const lastActivity = row?.last_activity || new Date().toISOString()
  const safety = ['Clear', 'Vehicle Detected', 'Fault'].includes(row?.safety_sensor_status)
    ? row.safety_sensor_status as Gate['safetySensorStatus']
    : 'Clear'
  return {
    id: String(row?.id || ''),
    name: String(row?.name || row?.id || 'Unnamed gate'),
    location: String(row?.location || ''),
    cameraId: String(row?.camera_id || ''),
    controllerId: '',
    status: row?.status === 'Online' ? 'Online' : 'Offline',
    barrier: row?.barrier === 'OPEN' ? 'OPEN' : 'CLOSED',
    mode: row?.mode === 'MANUAL' ? 'MANUAL' : 'AUTOMATIC',
    entriesToday: 0,
    lastActivity,
    vehiclePresenceDetected: Boolean(row?.vehicle_presence_detected),
    safetySensorStatus: safety,
    lastSensorUpdate: lastActivity,
  }
}

export function cameraFromApi(row: CameraRuntime): Camera {
  const enabled = Boolean(row.enabled)
  const connected = Boolean(row.runtime?.connected) || row.last_status === 'Online'
  return {
    id: row.id,
    name: row.name,
    location: row.location,
    gateId: row.gate_id,
    sourceType: row.source_type || '',
    sourceUrl: row.source_url || '',
    enabled,
    status: enabled && connected ? 'Online' : 'Offline',
    lastConnection: row.runtime?.last_frame_at || row.last_seen_at || '',
    lastError: row.last_error || row.runtime?.last_error || null,
  }
}

export function modelFromApi(row: AiModelRow): AIModel {
  const version = String(row.version || '').replace(/^v/i, '')
  return {
    id: row.id,
    category: 'Vehicle Detection',
    name: row.model_id,
    version,
    status: row.status === 'Active' ? 'Active' : 'Inactive',
    accuracy: null,
    lastUpdated: row.updated_at || row.created_at || '',
    size: '—',
    description: `Configured ${row.provider || 'inference'} model${row.workspace ? ` for workspace ${row.workspace}` : ''}.`,
    metricLabel: 'Reported Accuracy',
    provider: row.provider || '',
    workspace: row.workspace ?? null,
    supportedClasses: row.supported_classes ?? null,
  }
}

interface AppContextValue {
  data: AppData
  setData: React.Dispatch<React.SetStateAction<AppData>>
  resetData: () => void
  audit: (action: string, module: string, details: string, result?: 'Success' | 'Failed', targetId?: string) => void
  profilesLoading: boolean
  profilesError: string | null
  refreshProfiles: () => Promise<void>
  refreshInfrastructure: () => Promise<void>
}

const AppContext = createContext<AppContextValue | null>(null)

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(() => {
    purgeLegacyStorage()
    return createEmptyData()
  })
  const [profilesLoading, setProfilesLoading] = useState(false)
  const [profilesError, setProfilesError] = useState<string | null>(null)

  const loadProfiles = useCallback(async () => {
    setProfilesLoading(true)
    try {
      const profiles = await fetchProfiles()
      const currentUser = getCurrentSessionUser()
      if (currentUser) {
        const currentProfile = profiles.find(profile => profile.id === currentUser.id)
        if (!currentProfile || currentProfile.status !== 'Active') {
          clearSession()
          await signOutSupabase()
          return
        }
        if (
          currentProfile.name !== currentUser.name ||
          currentProfile.email !== currentUser.email ||
          currentProfile.role !== currentUser.role ||
          currentProfile.status !== currentUser.status
        ) {
          setSession({
            id: currentProfile.id,
            name: currentProfile.name,
            email: currentProfile.email,
            role: currentProfile.role,
            status: currentProfile.status,
          }, getSession()?.remember)
        }
      }
      setData(prev => ({ ...prev, admins: profiles }))
      setProfilesError(null)
    } catch (error: any) {
      setProfilesError(error?.message || 'Unable to load user profiles from Supabase.')
    } finally {
      setProfilesLoading(false)
    }
  }, [])

  const refreshProfiles = useCallback(async () => {
    if (!supabase) {
      setProfilesError('Supabase is not configured. Set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY in client/web-client/.env.')
      return
    }
    try {
      const { data: { session } } = await supabase.auth.getSession()
      if (!session) return
      await loadProfiles()
    } catch (error: any) {
      setProfilesError(error?.message || 'Unable to read the Supabase session.')
    }
  }, [loadProfiles])

  const refreshInfrastructure = useCallback(async () => {
    if (!getCurrentSessionUser()) return
    const [gatesResult, camerasResult, modelsResult] = await Promise.allSettled([
      detectionApi.gates(),
      detectionApi.cameras(),
      detectionApi.models(),
    ])
    const gates = gatesResult.status === 'fulfilled' && Array.isArray(gatesResult.value?.gates)
      ? gatesResult.value.gates.map(gateFromApi)
      : null
    const cameras = camerasResult.status === 'fulfilled' && Array.isArray(camerasResult.value?.cameras)
      ? camerasResult.value.cameras.map(cameraFromApi)
      : null
    const models = modelsResult.status === 'fulfilled' && Array.isArray(modelsResult.value?.models)
      ? modelsResult.value.models.map(modelFromApi)
      : null
    if (gates === null && cameras === null && models === null) return
    setData(prev => ({
      ...prev,
      gates: gates ?? prev.gates,
      cameras: cameras ?? prev.cameras,
      models: models ?? prev.models,
    }))
  }, [])

  useEffect(() => {
    if (getCurrentSessionUser()) {
      void refreshProfiles()
      void refreshInfrastructure()
    }

    const onSessionChanged = () => {
      if (getCurrentSessionUser()) {
        void refreshProfiles()
        void refreshInfrastructure()
      } else {
        setData(createEmptyData())
        setProfilesError(null)
      }
    }
    window.addEventListener(SESSION_EVENT, onSessionChanged)
    window.addEventListener('storage', onSessionChanged)

    let subscription: { unsubscribe: () => void } | null = null
    if (supabase) {
      const { data: authData } = supabase.auth.onAuthStateChange((event, session) => {
        if (!session) {
          setData(prev => ({ ...prev, admins: [] }))
          if (event === 'SIGNED_OUT' && getCurrentSessionUser()) clearSession()
          return
        }
        if (getCurrentSessionUser()) {
          window.setTimeout(() => { void loadProfiles() }, 0)
        }
      })
      subscription = authData.subscription
    }

    return () => {
      window.removeEventListener(SESSION_EVENT, onSessionChanged)
      window.removeEventListener('storage', onSessionChanged)
      subscription?.unsubscribe()
    }
  }, [loadProfiles, refreshInfrastructure, refreshProfiles])

  const resetData = useCallback(() => setData(createEmptyData()), [])

  const audit = useCallback((action: string, module: string, details: string, result: 'Success' | 'Failed' = 'Success', targetId?: string) => {
    const actor = getCurrentSessionUser()
    setData(prev => ({
      ...prev,
      auditLogs: [{
        id: `AUD-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: new Date().toISOString(),
        admin: actor?.name || 'System',
        actorId: actor?.id,
        actorRole: actor?.role,
        action,
        module,
        details,
        ipAddress: '',
        result,
        targetId,
      }, ...prev.auditLogs],
    }))
  }, [])

  const value = useMemo(() => ({
    data,
    setData,
    resetData,
    audit,
    profilesLoading,
    profilesError,
    refreshProfiles,
    refreshInfrastructure,
  }), [data, resetData, audit, profilesLoading, profilesError, refreshProfiles, refreshInfrastructure])

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp must be used within AppProvider')
  return context
}
