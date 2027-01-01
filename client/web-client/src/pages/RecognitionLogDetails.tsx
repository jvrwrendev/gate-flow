import { ArrowLeft, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { PageHeader } from '@/components/shared/PageHeader'
import { DetectionDetails } from '@/components/detection/DetectionDetails'
import { DetectionDetailSkeleton } from '@/components/shared/PageSkeletons'
import { detectionApi, type DetectionEvent } from '@/services/detectionApi'

export function RecognitionLogDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [log, setLog] = useState<DetectionEvent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    if (!id) return
    setLoading(true)
    try {
      const found = await detectionApi.detection(id)
      setLog(found)
      setError(null)
    } catch (e: any) {
      setLog(null)
      setError(e?.status === 404 ? 'This saved detection record was not found.' : (e?.message || 'Failed to load detection record'))
    } finally {
      setLoading(false)
    }
  }, [id])

  useEffect(() => { void load() }, [load])

  if (!log) {
    if (loading) return <DetectionDetailSkeleton />
    return (
      <div className="space-y-5">
        <PageHeader title="Detection Record" description={id ? `Record ID: ${id}` : 'Record'} actions={<Button variant="outline" onClick={() => navigate('/ai/logs')}><ArrowLeft className="h-4 w-4" />Back to Recognition Logs</Button>} />
        <Card><CardContent className="flex flex-col items-center gap-3 py-10 text-center text-sm text-slate-500">
          <p>{error || 'Detection record not available.'}</p>
          {error && <Button variant="outline" size="sm" onClick={() => void load()}><RefreshCw className="h-4 w-4" />Retry</Button>}
        </CardContent></Card>
      </div>
    )
  }

  const ocrStatus = log.ocrStatus || log.plate?.status || 'No Plate Found'
  return (
    <div className="space-y-5">
      <PageHeader
        title="Detection Record"
        description={`Record ID: ${log.id} · saved capture details and images`}
        actions={
          <div className="flex items-center gap-2">
            <Badge variant={ocrStatus === 'Text Recognized' ? 'success' : ocrStatus === 'Recognition Failed' ? 'destructive' : 'secondary'}>{ocrStatus}</Badge>
            <Button variant="outline" onClick={() => navigate('/ai/logs')}><ArrowLeft className="h-4 w-4" />Back</Button>
          </div>
        }
      />

      <Card>
        <CardHeader className="border-b border-slate-100 pb-4">
          <CardTitle className="text-base">Captured Passage</CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <DetectionDetails event={log} />
        </CardContent>
      </Card>
    </div>
  )
}
