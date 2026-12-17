import { useEffect, useState } from 'react'
import { RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { PageHeader } from '@/components/shared/PageHeader'
import { detectionApi, type AiModelRow } from '@/services/detectionApi'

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

  const modelId = runtime?.modelId || 'gateguard-ai'
  const version = runtime?.modelVersion || '2'
  const workspace = runtime?.workspace || 'angelos-workspace-kdakl'

  return <div className="space-y-5">
    <PageHeader title="AI Model Management" description="RF-DETR Small vehicle detection model (Roboflow hosted inference). Testing mode: no detection results are stored in the database." actions={<Button variant="outline" onClick={load}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>} />

    <Card>
      <CardHeader>
        <div>
          <CardTitle>Roboflow RF-DETR Small (GATEGUARD AI 2)</CardTitle>
          <p className="mt-1 text-xs text-slate-500">Backend-hosted inference. Actual class names come from model predictions.</p>
        </div>
        <Badge variant={runtime?.ok ? 'success' : 'warning'}>{runtime?.ok ? 'Connected' : 'Not Connected'}</Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 flex gap-2"><AlertCircle className="h-4 w-4 mt-0.5" />{error}</div>}
        <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          {[['Provider', runtime?.provider || 'roboflow'],['Workspace', workspace],['Model ID', modelId],['Version', `v${version}`],['Confidence Threshold', runtime?.confidenceThreshold != null ? `${Math.round(runtime.confidenceThreshold*100)}%` : '—'],['Session Detections', String(runtime?.sessionDetectionCount ?? 0)]].map(([k,v]) => (
            <div key={String(k)} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{k}</p><p className="mt-1 font-medium text-slate-900 break-words">{String(v)}</p></div>
          ))}
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700 space-y-2">
          <p><span className="font-medium">Runtime status:</span> {runtime?.detail || 'Unknown'}</p>
          <p><span className="font-medium">Capabilities:</span> Real RF-DETR object detection. Displays actual class names, confidence, and bounding boxes from model predictions. Supports multiple detections per image.</p>
          <p><span className="font-medium">Testing mode:</span> Detection results are returned by the API and kept in memory only. No detection records or images are saved to the database.</p>
        </div>
        <p className="text-[11px] text-slate-500">API key and model settings are stored in backend environment variables. The frontend never receives the private Roboflow API key.</p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>Configured Models</CardTitle></CardHeader>
      <CardContent>
        {models.length === 0 ? <p className="text-sm text-slate-500">No model records found. Start the API server to seed the default model record.</p> : (
          <div className="space-y-3">
            {models.map(m => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
                <div>
                  <p className="font-medium text-slate-900">{m.model_id} <span className="text-slate-400">v{m.version}</span></p>
                  <p className="text-xs text-slate-500">{m.provider} · workspace: {m.workspace || '—'}</p>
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
