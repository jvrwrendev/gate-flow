import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { RefreshCw, ShieldCheck, AlertCircle } from 'lucide-react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { PageHeader } from '@/components/shared/PageHeader'
import { detectionApi, type AiModelRow } from '@/services/detectionApi'
import { AIModelsSkeleton } from '@/components/shared/PageSkeletons'

export function AIModels() {
  const navigate = useNavigate()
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

  const modelId = runtime?.modelId || models[0]?.model_id || '—'
  const version = runtime?.modelVersion || models[0]?.version || ''
  const workspace = runtime?.workspace || models[0]?.workspace || '—'
  const provider = runtime?.provider || models[0]?.provider || '—'
  const versionLabel = version ? `v${String(version).replace(/^v/i, '')}` : '—'

  return <div className="space-y-5">
    <PageHeader title="AI Model Management" description="Configured detection models and live inference runtime status from the backend API." actions={<Button variant="outline" onClick={load}><RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />Refresh</Button>} />

    {loading && models.length === 0 ? (
      <AIModelsSkeleton />
    ) : (
    <>
    <Card>
      <CardHeader>
        <div>
          <CardTitle>Detection Model Runtime</CardTitle>
          <p className="mt-1 text-xs text-slate-500">Backend-hosted inference. Actual class names come from model predictions.</p>
        </div>
        <Badge variant={runtime?.ok ? 'success' : 'warning'}>{runtime?.ok ? 'Connected' : 'Not Connected'}</Badge>
      </CardHeader>
      <CardContent className="space-y-4">
        {error && <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 flex gap-2"><AlertCircle className="h-4 w-4 mt-0.5" />{error}</div>}
        <div className="grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
          {[['Provider', provider],['Workspace', workspace],['Model ID', modelId],['Version', versionLabel],['Confidence Threshold', runtime?.confidenceThreshold != null ? `${Math.round(runtime.confidenceThreshold*100)}%` : '—'],['Session Detections', runtime?.sessionDetectionCount != null ? String(runtime.sessionDetectionCount) : '—']].map(([k,v]) => (
            <div key={String(k)} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3"><p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{k}</p><p className="mt-1 font-medium text-slate-900 break-words">{String(v)}</p></div>
          ))}
        </div>
        <div className="rounded-lg border border-slate-200 bg-white p-4 text-sm text-slate-700 space-y-2">
          <p><span className="font-medium">Runtime status:</span> {runtime?.detail || 'Not reported'}</p>
          <p><span className="font-medium">Capabilities:</span> Object detection predictions from the configured backend provider. Displays actual class names, confidence, and bounding boxes from model predictions. Supports multiple detections per image.</p>
          <p><span className="font-medium">Persistence:</span> Persisted detections are available in Recognition Logs.</p>
        </div>
        <p className="text-[11px] text-slate-500">API key and model settings are stored in backend environment variables. The frontend never receives the private inference API key.</p>
      </CardContent>
    </Card>

    <Card>
      <CardHeader><CardTitle>Configured Models</CardTitle></CardHeader>
      <CardContent>
        {models.length === 0 ? <p className="text-sm text-slate-500">No model records were returned by the API.</p> : (
          <div className="space-y-3">
            {models.map(m => (
              <div key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
                <button type="button" onClick={() => navigate(`/ai/models/${m.id}`)} className="min-w-0 flex-1 text-left">
                  <p className="font-medium text-slate-900 hover:text-blue-700">{m.model_id} <span className="text-slate-400">{m.version ? `v${String(m.version).replace(/^v/i, '')}` : ''}</span></p>
                  <p className="text-xs text-slate-500">{m.provider} · workspace: {m.workspace || '—'}</p>
                </button>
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
    </>
    )}
  </div>
}
