import { ArrowLeft } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { PageHeader } from '@/components/shared/PageHeader'
import { DetailField, DetailGrid, DetailSection } from '@/components/shared/DetailField'
import { detectionApi, type DetectionEvent } from '@/services/detectionApi'

export function RecognitionLogDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data } = useApp()
  const [log, setLog] = useState<DetectionEvent | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    detectionApi.detections({ limit: 200 }).then(res => {
      const found = (res.detections || []).find(d => d.id === id) || null
      setLog(found)
      if (!found) setError('Detection result not found in current testing session (results are memory-only).')
    }).catch((e: any) => setError(e?.message || 'Failed to load detection result'))
  }, [id])

  const cameraName = (cameraId: string) => data.cameras.find(c => c.id === cameraId)?.name || cameraId
  const gateName = (gateId?: string | null) => gateId ? (data.gates.find(g => g.id === gateId)?.name || gateId) : '—'

  if (!log) {
    return (
      <div className="space-y-5">
        <PageHeader title="Recognition Record" description={id ? `Record ID: ${id}` : 'Record'} actions={<Button variant="outline" onClick={() => navigate('/ai/logs')}><ArrowLeft className="h-4 w-4" />Back to Recognition Logs</Button>} />
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">{error || 'Loading...'}</CardContent></Card>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Detection Record"
        description={`Record ID: ${log.id}`}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={log.decision==='DETECTED'?'success':log.decision==='DETECTED_DUPLICATE'?'warning':'secondary'}>{log.decision}</Badge>
            <Button variant="outline" onClick={() => navigate('/ai/logs')}><ArrowLeft className="h-4 w-4" />Back</Button>
          </div>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader><CardTitle>Detection Summary</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Detected Vehicle Class</p>
              <p className="mt-1 text-2xl font-semibold text-slate-900">{log.primaryClass || 'None'}</p>
              <p className="mt-2 text-sm text-slate-600">Confidence: <span className="font-mono font-semibold">{log.confidence != null ? `${Math.round(log.confidence*100)}%` : '—'}</span></p>
            </div>
            <div className="text-xs text-slate-500">
              <p className="font-medium text-slate-700">Bounding boxes</p>
              {log.boxes?.length ? (
                <ul className="mt-1 space-y-1">
                  {log.boxes.map((b, i) => (
                    <li key={i} className="font-mono">{b.classLabel} {Math.round(b.confidence*100)}% · x:{Math.round(b.x)} y:{Math.round(b.y)} w:{Math.round(b.width)} h:{Math.round(b.height)}</li>
                  ))}
                </ul>
              ) : <p className="mt-1">No bounding boxes (classification-only result or no detection).</p>}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Detection Details</CardTitle></CardHeader>
          <CardContent>
            <DetailSection>
              <DetailGrid>
                <DetailField label="Timestamp" value={new Date(log.timestamp).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} />
                <DetailField label="Decision" value={<Badge variant={log.decision==='DETECTED'?'success':log.decision==='DETECTED_DUPLICATE'?'warning':'secondary'}>{log.decision}</Badge>} />
                <DetailField label="Vehicle Class" value={log.primaryClass || '—'} />
                <DetailField label="Confidence Score" value={log.confidence != null ? `${Math.round(log.confidence*100)}%` : '—'} />
                <DetailField label="Camera" value={cameraName(log.cameraId)} />
                <DetailField label="Gate" value={gateName(log.gateId)} />
                <DetailField label="AI Provider" value={log.provider} />
                <DetailField label="Model" value={`${log.modelId} / v${log.modelVersion}`} />
                <DetailField label="Plate Number" value="Not available" />
                <DetailField label="Vehicle Color" value="Not available" />
                <DetailField label="Reason / Remarks" value={log.reason} className="sm:col-span-2" />
              </DetailGrid>
            </DetailSection>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
