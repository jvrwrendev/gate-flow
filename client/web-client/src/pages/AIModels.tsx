import { useEffect, useState } from 'react'
import { RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { PageHeader } from '@/components/shared/PageHeader'
import { detectionApi, type AiModelRow } from '@/services/detectionApi'

const MODEL_URL = 'https://universe.roboflow.com/thesis-vdkcz/vehicle-classification-philippines'

export function AIModels() {
  const [models, setModels] = useState<AiModelRow[]>([])
  const [runtime, setRuntime] = useState<any>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = async () => {
    setLoading(true)
    try {
      const res = await detectionApi.models()
      setModels(res.models || [])
      setRuntime(res.runtime || null)
      setError(null)
    } catch (e: any) {
      setError(e?.message || 'Failed to load AI model status')
    } finally { setLoading(false) }
  }
  useEffect(() => { void load() }, [])

  return <div className="space-y-5">
    <PageHeader title="AI Model Management" description="Real vehicle detection model configuration (Roboflow hosted inference). No fake detection results." actions={<Button variant="outline" onClick={load}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>} />

    <Card>
      <CardHeader>
        <div>
          <CardTitle>Roboflow Vehicle Classification (Philippines)</CardTitle>
          <p className="mt-1 text-xs text-slate-500">Pretrained model integrated via backend inference provider.</p>
        </div>
        <Badge variant={runtime?.ok ? 'success' : 'warning'}>{runtime?.ok ? 'Connected' : 'Not Connected'}</Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 flex gap-2"><AlertCircle className="h-4 w-4 mt-0.5" />{error}</div>}
        <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          {[['Provider', runtime?.provider || 'roboflow'],['Model ID', runtime?.detail?.includes('/') ? runtime.detail.split(' for ')[1]?.split(' via')[0] || 'vehicle-classification-philippines' : 'vehicle-classification-philippines'],['Supported Classes', (runtime?.supportedClasses || ['Bus','Car','Jeepney','Motorcycle','Tricycle','Truck','Van']).join(', ')],['Confidence Threshold', runtime?.confidenceThreshold != null ? `${Math.round(runtime.confidenceThreshold*100)}%` : '—']].map(([k,v]) => (
            <div key={String(k)} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{k}</p><p className="mt-1 font-medium text-slate-900 break-words">{String(v)}</p></div>
          ))}
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700 space-y-2">
          <p><span className="font-medium">Model reference:</span> <a className="text-blue-700 underline" href={MODEL_URL} target="_blank" rel="noreferrer">{MODEL_URL}</a></p>
          <p><span className="font-medium">Runtime status:</span> {runtime?.detail || 'Unknown'}</p>
          <p><span className="font-medium">Capabilities:</span> Vehicle class detection only (Bus, Car, Jeepney, Motorcycle, Tricycle, Truck, Van). No license plate recognition. No vehicle color detection.</p>
        </div>
        <p className="text-[11px] text-slate-500">API key and model settings are stored in backend environment variables. The frontend never receives the private Roboflow API key.</p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>Configured Models (Database)</CardTitle></CardHeader>
      <CardContent>
        {models.length === 0 ? <p className="text-sm text-slate-500">No model records found. Start the API server to seed the default model record.</p> : (
          <div className="space-y-3">
            {models.map(m => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
                <div>
                  <p className="font-medium text-slate-900">{m.model_id} <span className="text-slate-400">v{m.version}</span></p>
                  <p className="text-xs text-slate-500">{m.provider} · workspace: {m.workspace || '—'} · classes: {(() => { try { return JSON.parse(m.supported_classes).join(', ') } catch { return m.supported_classes } })()}</p>
                </div>
                <Badge variant={m.status === 'Active' ? 'success' : 'secondary'}>{m.status}</Badge>
              </div>
            ))}
          </div>
        )}
        <div className="mt-4 flex items-start gap-2 text-xs text-slate-500">
          <ShieldCheck className="mt-0.5 h-4 w-4 text-slate-400" />
          <span>Local YOLO provider is supported by configuration contract (<code>AI_PROVIDER=local_yolo</code>) but requires a local runtime adapter implementation.</span>
        </div>
      </CardContent>
    </Card>
  </div>
}
