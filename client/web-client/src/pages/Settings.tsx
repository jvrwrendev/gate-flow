import { useEffect, useState } from 'react'
import { AlertCircle, RefreshCw, Save } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Switch } from '@/components/ui/Switch'
import { PageHeader } from '@/components/shared/PageHeader'
import { usePermissions } from '@/hooks/usePermissions'
import { detectionApi } from '@/services/detectionApi'

interface DetectionSettingsForm {
  confidenceThreshold: number
  duplicateWindowSeconds: number
  frameSampleMs: number
  autoOpenOnAuthorized: boolean
}

function normalizeSettings(raw: any): DetectionSettingsForm {
  if (
    typeof raw?.confidenceThreshold !== 'number' ||
    typeof raw?.duplicateWindowSeconds !== 'number' ||
    typeof raw?.frameSampleMs !== 'number' ||
    typeof raw?.autoOpenOnAuthorized !== 'boolean'
  ) {
    throw new Error('The API returned incomplete detection settings.')
  }
  return {
    confidenceThreshold: Math.round(Math.max(0, Math.min(1, raw.confidenceThreshold)) * 100),
    duplicateWindowSeconds: raw.duplicateWindowSeconds,
    frameSampleMs: raw.frameSampleMs,
    autoOpenOnAuthorized: raw.autoOpenOnAuthorized,
  }
}

export function Settings() {
  const { audit } = useApp()
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('settings:manage')
  const [form, setForm] = useState<DetectionSettingsForm | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const raw = await detectionApi.settings()
      setForm(normalizeSettings(raw))
      setError(null)
    } catch (loadError: any) {
      setError(loadError?.message || 'Unable to load detection settings from the API.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { void load() }, [])

  const save = async () => {
    if (!form) return
    if (!canManage) {
      toast('Permission denied', 'error', 'You are not authorized to manage system settings.')
      return
    }
    if (!Number.isFinite(form.confidenceThreshold) || form.confidenceThreshold < 0 || form.confidenceThreshold > 100) {
      toast('Invalid threshold', 'error', 'Recognition confidence threshold must be between 0 and 100.')
      return
    }
    if (!Number.isFinite(form.duplicateWindowSeconds) || form.duplicateWindowSeconds < 1) {
      toast('Invalid duplicate window', 'error', 'Duplicate window must be at least 1 second.')
      return
    }
    if (!Number.isFinite(form.frameSampleMs) || form.frameSampleMs < 500) {
      toast('Invalid frame interval', 'error', 'Frame sampling interval must be at least 500 ms.')
      return
    }

    setSaving(true)
    try {
      const updated = await detectionApi.updateSettings({
        confidenceThreshold: form.confidenceThreshold / 100,
        duplicateWindowSeconds: Math.floor(form.duplicateWindowSeconds),
        frameSampleMs: Math.floor(form.frameSampleMs),
        autoOpenOnAuthorized: form.autoOpenOnAuthorized,
      })
      setForm(normalizeSettings(updated))
      setError(null)
      audit('Updated detection settings', 'System Settings', 'Recognition, duplicate window, frame sampling, and automatic gate settings')
      toast('Settings saved', 'success')
    } catch (saveError: any) {
      const message = saveError?.message || 'Unable to save detection settings.'
      setError(message)
      toast('Settings save failed', 'error', message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="System Settings"
        description="Configure the detection settings stored by the backend API."
        actions={form ? <Button onClick={() => void save()} loading={saving} disabled={!canManage} title={canManage ? undefined : 'Requires settings:manage permission.'}><Save className="h-4 w-4" />Save Settings</Button> : undefined}
      />

      {error && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span className="min-w-0 flex-1">{error}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void load()}><RefreshCw className="h-3.5 w-3.5" />Retry</Button>
        </div>
      )}

      {loading && !form ? (
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">Loading settings...</CardContent></Card>
      ) : form ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Recognition & Gate Automation</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Field label="Recognition confidence threshold (%)" hint="Stored as a value from 0 to 1 by the API.">
                <Input
                  type="number"
                  min={0}
                  max={100}
                  value={form.confidenceThreshold}
                  onChange={e => setForm({ ...form, confidenceThreshold: Number(e.target.value) })}
                />
              </Field>
              <Field label="Duplicate detection window (seconds)">
                <Input
                  type="number"
                  min={1}
                  value={form.duplicateWindowSeconds}
                  onChange={e => setForm({ ...form, duplicateWindowSeconds: Number(e.target.value) })}
                />
              </Field>
              <Field label="Camera frame sampling interval (ms)">
                <Input
                  type="number"
                  min={500}
                  step={100}
                  value={form.frameSampleMs}
                  onChange={e => setForm({ ...form, frameSampleMs: Number(e.target.value) })}
                />
              </Field>
              <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">Automatic gate operation</p>
                  <p className="text-xs text-slate-500">Allow the API to open a gate automatically for authorized detections.</p>
                </div>
                <Switch
                  checked={form.autoOpenOnAuthorized}
                  onCheckedChange={v => setForm({ ...form, autoOpenOnAuthorized: v })}
                  label="Automatic gate operation"
                />
              </label>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Notifications & Platform</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
                Platform name: <span className="font-medium text-slate-900">GATEGUARD</span> · Timezone: <span className="font-medium text-slate-900">Asia/Manila</span>
              </div>
              <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 p-3 opacity-70">
                <div>
                  <p className="text-sm font-medium text-slate-900">Email notifications</p>
                  <p className="text-xs text-slate-500">No notification delivery endpoint is configured.</p>
                </div>
                <Switch checked={false} onCheckedChange={() => {}} label="Email notifications" disabled />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 p-3 opacity-70">
                <div>
                  <p className="text-sm font-medium text-slate-900">Push notifications</p>
                  <p className="text-xs text-slate-500">No notification delivery endpoint is configured.</p>
                </div>
                <Switch checked={false} onCheckedChange={() => {}} label="Push notifications" disabled />
              </label>
              <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 p-3 opacity-70">
                <div>
                  <p className="text-sm font-medium text-slate-900">Incident alerts</p>
                  <p className="text-xs text-slate-500">No notification delivery endpoint is configured.</p>
                </div>
                <Switch checked={false} onCheckedChange={() => {}} label="Incident alerts" disabled />
              </label>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  )
}
