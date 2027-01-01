import { ArrowLeft } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { PageHeader } from '@/components/shared/PageHeader'
import { DetailField, DetailGrid, DetailSection } from '@/components/shared/DetailField'
import { DetailPageSkeleton } from '@/components/shared/PageSkeletons'
import { Skeleton } from '@/components/ui/Skeleton'
import { detectionApi } from '@/services/detectionApi'

interface GateEventRow {
  id: string
  timestamp: string
  gate_id?: string
  action: string
  source?: string
  actor?: string | null
  result: string
  details?: string
}

function formatTimestamp(value?: string) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })
}

export function GateDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data, infrastructureLoading } = useApp()
  const gate = useMemo(() => data.gates.find(g => g.id === id), [data.gates, id])
  const [events, setEvents] = useState<GateEventRow[]>([])
  const [eventsLoading, setEventsLoading] = useState(true)
  const [eventsError, setEventsError] = useState<string | null>(null)

  useEffect(() => {
    if (!id) return
    let active = true
    setEventsLoading(true)
    detectionApi.gateDetails(id)
      .then(result => {
        if (!active) return
        setEvents(Array.isArray(result?.events) ? result.events.slice(0, 20) : [])
        setEventsError(null)
      })
      .catch((error: any) => {
        if (!active) return
        setEventsError(error?.message || 'Unable to load gate events.')
      })
      .finally(() => { if (active) setEventsLoading(false) })
    return () => { active = false }
  }, [id])

  if (!gate && infrastructureLoading) {
    return <DetailPageSkeleton fields={12} />
  }

  if (!gate) {
    return (
      <div className="space-y-5">
        <PageHeader title="Gate Not Found" description="The requested gate could not be found." actions={<Button variant="outline" onClick={() => navigate('/gates')}><ArrowLeft className="h-4 w-4" />Back to Gates</Button>} />
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">This gate may not be loaded from the API or the link is invalid.</CardContent></Card>
      </div>
    )
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={`${gate.name} Activity`}
        description={gate.id}
        actions={
          <div className="flex items-center gap-2">
            <Badge value={gate.status} />
            <Button variant="outline" onClick={() => navigate('/gates')}><ArrowLeft className="h-4 w-4" />Back</Button>
          </div>
        }
      />

      <Card>
        <CardHeader><CardTitle>Gate Information</CardTitle></CardHeader>
        <CardContent>
          <DetailSection>
            <DetailGrid>
              <DetailField label="Gate ID" value={gate.id} mono />
              <DetailField label="Name" value={gate.name} />
              <DetailField label="Location" value={gate.location || '—'} />
              <DetailField label="Controller" value={gate.controllerId || '—'} />
              <DetailField label="Assigned Camera" value={gate.cameraId || '—'} />
              <DetailField label="Entries Today" value={gate.entriesToday} />
              <DetailField label="Barrier" value={gate.barrier} />
              <DetailField label="Mode" value={gate.mode} />
              <DetailField label="Safety Sensor" value={gate.safetySensorStatus} />
              <DetailField label="Vehicle Presence" value={gate.vehiclePresenceDetected ? 'Detected' : 'Clear'} />
              <DetailField label="Status" value={<Badge value={gate.status} />} />
              <DetailField label="Last Activity" value={formatTimestamp(gate.lastActivity)} />
            </DetailGrid>
          </DetailSection>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Recent Gate Events</CardTitle></CardHeader>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50/60 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3 font-medium">Time</th>
                  <th className="px-4 py-3 font-medium">Action</th>
                  <th className="px-4 py-3 font-medium">Source</th>
                  <th className="px-4 py-3 font-medium">Actor</th>
                  <th className="px-4 py-3 font-medium">Result</th>
                  <th className="px-4 py-3 font-medium">Details</th>
                </tr>
              </thead>
              <tbody>
                {eventsLoading ? (
                  Array.from({ length: 5 }).map((_, row) => (
                    <tr key={`gate-event-skeleton-${row}`} className="border-b border-slate-100 last:border-0" aria-hidden="true">
                      {Array.from({ length: 6 }).map((__, col) => (
                        <td key={col} className="px-4 py-3.5">
                          <Skeleton className="h-4" style={{ width: col === 0 ? '80%' : `${55 + ((row + col) % 3) * 15}%` }} />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : eventsError ? (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-red-600">{eventsError}</td></tr>
                ) : events.length === 0 ? (
                  <tr><td colSpan={6} className="px-4 py-10 text-center text-sm text-slate-500">No gate events recorded yet.</td></tr>
                ) : events.map(event => (
                  <tr key={event.id} className="border-b border-slate-100 last:border-0">
                    <td className="px-4 py-3 text-slate-500">{formatTimestamp(event.timestamp)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{event.action}</td>
                    <td className="px-4 py-3 text-slate-600">{event.source || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{event.actor || '—'}</td>
                    <td className="px-4 py-3"><Badge value={event.result} /></td>
                    <td className="px-4 py-3 text-slate-600">{event.details || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
