import { useEffect, useState } from 'react'
import { AlertCircle, Save, RefreshCw } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Switch } from '@/components/ui/Switch'
import { PageHeader } from '@/components/shared/PageHeader'
import { usePermissions } from '@/hooks/usePermissions'
import { detectionApi } from '@/services/detectionApi'

interface DetectionConfigurationForm {
  confidenceThreshold: number
  duplicateWindowSeconds: number
  frameSampleMs: number
  autoOpenOnAuthorized: boolean
}

function parseSettings(raw: any): DetectionConfigurationForm {
  if (
    typeof raw?.confidenceThreshold !== 'number' ||
    typeof raw?.duplicateWindowSeconds !== 'number' ||
    typeof raw?.frameSampleMs !== 'number' ||
    typeof raw?.autoOpenOnAuthorized !== 'boolean'
  ) {
    throw new Error('The API returned incomplete detection settings.')
  }
  return {
    confidenceThreshold: raw.confidenceThreshold,
    duplicateWindowSeconds: raw.duplicateWindowSeconds,
    frameSampleMs: raw.frameSampleMs,
    autoOpenOnAuthorized: raw.autoOpenOnAuthorized,
  }
}

export function AIConfiguration() {
  const { toast } = useToast()
  const { hasPermission } = usePermissions()
  const canManage = hasPermission('settings:manage')
  const [form, setForm] = useState<DetectionConfigurationForm | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const load = async () => {
    setLoading(true)
    try {
      const parsed = parseSettings(await detectionApi.settings())
      setForm(parsed)
      setError(null)
    } catch (loadError: any) {
      const message = loadError?.message || 'Failed to load settings'
      setError(message)
      toast('Failed to load settings', 'error', message)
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
    if (!Number.isFinite(form.confidenceThreshold) || form.confidenceThreshold < 0 || form.confidenceThreshold > 1) {
      toast('Invalid threshold', 'error', 'Confidence threshold must be between 0.0 and 1.0.')
      return
    }
    if (!Number.isFinite(form.duplicateWindowSeconds) || form.duplicateWindowSeconds < 1) {
      toast('Invalid duplicate window', 'error', 'Duplicate suppression window must be at least 1 second.')
      return
    }
    if (!Number.isFinite(form.frameSampleMs) || form.frameSampleMs < 500) {
      toast('Invalid frame interval', 'error', 'Camera frame sampling interval must be at least 500 ms.')
      return
    }

    setSaving(true)
    try {
      const saved = parseSettings(await detectionApi.updateSettings({
        confidenceThreshold: form.confidenceThreshold,
        duplicateWindowSeconds: Math.floor(form.duplicateWindowSeconds),
        frameSampleMs: Math.floor(form.frameSampleMs),
        autoOpenOnAuthorized: form.autoOpenOnAuthorized,
      }))
      setForm(saved)
      setError(null)
      toast('AI configuration saved', 'success')
    } catch (saveError: any) {
      const message = saveError?.message || 'Save failed'
      setError(message)
      toast('Save failed', 'error', message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Configuration"
        description="Real detection settings used by the backend inference service."
        actions={
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => void load()} disabled={loading || saving}>
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Reload
            </Button>
            <Button onClick={() => void save()} loading={saving} disabled={!form || loading || !canManage} title={canManage ? undefined : 'Requires settings:manage permission.'}>
              <Save className="h-4 w-4" />Save Configuration
            </Button>
          </div>
        }
      />

      {error && (
        <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-sm text-red-700">
          <AlertCircle className="h-4 w-4 shrink-0" />{error}
        </div>
      )}

      {loading && !form ? (
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">Loading detection settings...</CardContent></Card>
      ) : form ? (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader><CardTitle>Detection Thresholds</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <Field label="Confidence threshold (0.0 - 1.0)">
                <Input
                  type="number"
                  min={0}
                  max={1}
                  step={0.01}
                  value={form.confidenceThreshold}
                  onChange={e => setForm({ ...form, confidenceThreshold: Number(e.target.value) })}
                />
              </Field>
              <Field label="Duplicate suppression window (seconds)">
                <Input
                  type="number"
                  min={1}
                  max={300}
                  value={form.duplicateWindowSeconds}
                  onChange={e => setForm({ ...form, duplicateWindowSeconds: Number(e.target.value) })}
                />
              </Field>
              <Field label="Camera frame sample interval (ms)">
                <Input
                  type="number"
                  min={500}
                  max={60000}
                  step={100}
                  value={form.frameSampleMs}
                  onChange={e => setForm({ ...form, frameSampleMs: Number(e.target.value) })}
                />
              </Field>
              <p className="text-xs text-slate-500">Detections below confidence threshold are ignored. Duplicate detections for the same camera/class within the window are recorded as suppressed.</p>
            </CardContent>
          </Card>
          <Card>
            <CardHeader><CardTitle>Gate Automation</CardTitle></CardHeader>
            <CardContent className="space-y-4">
              <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 p-3">
                <div>
                  <p className="text-sm font-medium text-slate-900">Auto-open on authorized vehicle</p>
                  <p className="text-xs text-slate-500">Only when vehicle is explicitly authorized by a backend rule and safety sensors are clear. Classification alone never opens the gate.</p>
                </div>
                <Switch
                  checked={form.autoOpenOnAuthorized}
                  onCheckedChange={v => setForm({ ...form, autoOpenOnAuthorized: v })}
                  label="Auto-open on authorized vehicle"
                />
              </label>
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
                <p className="font-medium text-slate-800">Safety/authorization rules</p>
                <p>• Vehicle class detection does not verify identity.</p>
                <p>• Gate open requires explicit authorization + safety sensor clear.</p>
                <p>• Manual gate controls remain available to authorized personnel.</p>
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}
    </div>
  )
}
export function AIConfig() { return <AIConfiguration /> }
