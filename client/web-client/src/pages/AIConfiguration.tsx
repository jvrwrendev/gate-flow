import { useEffect, useState } from 'react'
import { Save, RefreshCw } from 'lucide-react'
import { useToast } from '@/components/ui/Toast'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Field, Input } from '@/components/ui/Field'
import { Switch } from '@/components/ui/Switch'
import { PageHeader } from '@/components/shared/PageHeader'
import { detectionApi } from '@/services/detectionApi'

export function AIConfiguration() {
  const { toast } = useToast()
  const [form, setForm] = useState({ confidenceThreshold: 0.6, duplicateWindowSeconds: 15, frameSampleMs: 1500, autoOpenOnAuthorized: false })
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const load = async () => {
    setLoading(true)
    try { const s = await detectionApi.settings(); setForm({ confidenceThreshold: s.confidenceThreshold ?? 0.6, duplicateWindowSeconds: s.duplicateWindowSeconds ?? 15, frameSampleMs: s.frameSampleMs ?? 1500, autoOpenOnAuthorized: Boolean(s.autoOpenOnAuthorized) }) }
    catch (e: any) { toast('Failed to load settings', 'error', e?.message) }
    finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  const save = async () => {
    setSaving(true)
    try {
      const saved = await detectionApi.updateSettings(form)
      setForm(saved)
      toast('AI configuration saved', 'success')
    } catch (e: any) { toast('Save failed', 'error', e?.message) }
    finally { setSaving(false) }
  }

  return <div className="space-y-5">
    <PageHeader title="AI Configuration" description="Real detection settings used by the backend inference service." actions={<div className="flex gap-2"><Button variant="outline" onClick={load}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin':''}`} />Reload</Button><Button onClick={save} disabled={saving}><Save className="h-4 w-4" />{saving ? 'Saving...' : 'Save Configuration'}</Button></div>} />
    <div className="grid gap-5 lg:grid-cols-2">
      <Card><CardHeader><CardTitle>Detection Thresholds</CardTitle></CardHeader><CardContent className="space-y-4">
        <Field label="Confidence threshold (0.0 - 1.0)"><Input type="number" min={0} max={1} step={0.01} value={form.confidenceThreshold} onChange={e=>setForm({...form,confidenceThreshold:Number(e.target.value)})} /></Field>
        <Field label="Duplicate suppression window (seconds)"><Input type="number" min={1} max={300} value={form.duplicateWindowSeconds} onChange={e=>setForm({...form,duplicateWindowSeconds:Number(e.target.value)})} /></Field>
        <Field label="Camera frame sample interval (ms)"><Input type="number" min={500} max={60000} step={100} value={form.frameSampleMs} onChange={e=>setForm({...form,frameSampleMs:Number(e.target.value)})} /></Field>
        <p className="text-xs text-slate-500">Detections below confidence threshold are ignored. Duplicate detections for the same camera/class within the window are recorded as suppressed.</p>
      </CardContent></Card>
      <Card><CardHeader><CardTitle>Gate Automation</CardTitle></CardHeader><CardContent className="space-y-4">
        <label className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 p-3"><div><p className="text-sm font-medium text-slate-900">Auto-open on authorized vehicle</p><p className="text-xs text-slate-500">Only when vehicle is explicitly authorized by a backend rule and safety sensors are clear. Classification alone never opens the gate.</p></div><Switch checked={form.autoOpenOnAuthorized} onCheckedChange={v=>setForm({...form,autoOpenOnAuthorized:v})} label="Auto-open on authorized vehicle" /></label>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 space-y-1">
          <p className="font-medium text-slate-800">Safety/authorization rules</p>
          <p>• Vehicle class detection does not verify identity.</p>
          <p>• Gate open requires explicit authorization + safety sensor clear.</p>
          <p>• Manual gate controls remain available to authorized personnel.</p>
        </div>
      </CardContent></Card>
    </div>
  </div>
}
export function AIConfig() { return <AIConfiguration /> }
