import { ArrowLeft } from 'lucide-react'
import { useMemo } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { PageHeader } from '@/components/shared/PageHeader'
import { CameraPlaceholder } from '@/components/shared/VehicleImage'
import { DetailField, DetailGrid, DetailSection } from '@/components/shared/DetailField'
import { DetailPageSkeleton } from '@/components/shared/PageSkeletons'

function formatDate(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function CameraDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data, infrastructureLoading } = useApp()
  const camera = useMemo(() => data.cameras.find(c => c.id === id), [data.cameras, id])

  if (!camera && infrastructureLoading) {
    return <DetailPageSkeleton showImage imageAspect="aspect-video" fields={10} />
  }

  if (!camera) {
    return (
      <div className="space-y-5">
        <PageHeader title="Camera Not Found" description="The requested camera could not be found." actions={<Button variant="outline" onClick={() => navigate('/cameras')}><ArrowLeft className="h-4 w-4" />Back to Cameras</Button>} />
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">This camera may not be loaded from the API or the link is invalid.</CardContent></Card>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Camera Details"
        description={camera.id}
        actions={
          <div className="flex items-center gap-2">
            <Badge value={camera.status} />
            <Button variant="outline" onClick={() => navigate('/cameras')}><ArrowLeft className="h-4 w-4" />Back</Button>
          </div>
        }
      />

      <div className="space-y-5">
        <Card>
          <CardHeader><CardTitle>Camera Preview</CardTitle></CardHeader>
          <CardContent>
            <CameraPlaceholder title={camera.name} online={camera.status === 'Online'} className="aspect-video w-full" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Camera Information</CardTitle></CardHeader>
          <CardContent>
            <DetailSection>
              <DetailGrid>
                <DetailField label="Camera ID" value={camera.id} mono />
                <DetailField label="Name" value={camera.name} />
                <DetailField label="Location" value={camera.location || '—'} />
                <DetailField label="Assigned Gate" value={camera.gateId || '—'} />
                <DetailField label="Source Type" value={camera.sourceType || '—'} />
                <DetailField label="Source URL" value={camera.sourceUrl || '—'} />
                <DetailField label="Configured State" value={<Badge value={camera.enabled ? 'Active' : 'Inactive'} />} />
                <DetailField label="Runtime Status" value={<Badge value={camera.status} />} />
                <DetailField label="Last Connection" value={formatDate(camera.lastConnection)} />
                <DetailField label="Last Error" value={camera.lastError || '—'} />
              </DetailGrid>
            </DetailSection>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
