import { Badge } from '@/components/ui/Badge'
import { CaptureImage } from '@/components/shared/CaptureImage'
import { cn } from '@/lib/utils'
import type { DetectionEvent } from '@/services/detectionApi'

function pct(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return '—'
  return `${Math.round(Number(value) * 100)}%`
}

function formatDate(iso?: string | null): string {
  if (!iso) return '—'
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString('en-PH', {
    timeZone: 'Asia/Manila',
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
  })
}

function statusVariant(status?: string | null): 'success' | 'destructive' | 'secondary' {
  if (status === 'Text Recognized' || status === 'Plate Recognized') return 'success'
  if (status === 'Recognition Failed') return 'destructive'
  return 'secondary'
}

function Field({ label, children, className }: { label: string; children: React.ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">{label}</p>
      <div className="mt-1 break-words text-sm font-medium text-slate-900">{children}</div>
    </div>
  )
}

export function DetectionDetails({ event, className }: { event: DetectionEvent; className?: string }) {
  const plateNumber = event.plateNumber || event.plate?.plateNumber || null
  const vehicleType = event.vehicleType || event.primaryClass || null
  const ocrStatus = event.ocrStatus || event.plate?.status || 'No Plate Found'
  const plateDetectionConfidence = event.plateDetectionConfidence ?? event.plate?.detectionConfidence ?? event.plate?.boxes?.[0]?.confidence ?? null
  const ocrConfidence = event.ocrConfidence ?? event.plate?.ocrConfidence ?? null
  const cameraLabel = event.cameraName || event.cameraId
  const vehicleSrc = event.vehicleImageUrl || event.frameImageUrl || null
  const plateSrc = event.plateImageUrl || event.plate?.croppedImage || null
  const plateBoxes = event.plate?.boxes || []

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant={ocrStatus === 'Text Recognized' ? 'success' : ocrStatus === 'Recognition Failed' ? 'destructive' : 'secondary'}>{ocrStatus}</Badge>
        {event.direction && <Badge variant="secondary">{event.direction}</Badge>}
        {event.captureStatus && <Badge variant={event.captureStatus === 'captured' ? 'success' : 'warning'}>{event.captureStatus === 'captured' ? 'Saved capture' : event.captureStatus === 'partial' ? 'Partial capture' : 'Capture unavailable'}</Badge>}
        {!event.captureStatus && event.decision && <Badge variant={event.decision === 'DETECTED' ? 'success' : 'secondary'}>{event.decision}</Badge>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-950 p-2">
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-300">Captured Vehicle Image</p>
          <CaptureImage
            src={vehicleSrc}
            alt={`Captured vehicle from ${cameraLabel}`}
            className="h-48 w-full rounded-md bg-slate-900 object-contain sm:h-56"
            placeholderClassName="h-48 w-full border-slate-700 bg-slate-900 text-slate-400 sm:h-56"
            fallbackText="Vehicle image not available"
          />
        </div>
        <div className="min-w-0 rounded-lg border border-slate-200 bg-slate-950 p-2">
          <p className="mb-2 px-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-300">Captured Plate Image</p>
          <CaptureImage
            src={plateSrc}
            alt={plateNumber ? `Captured plate ${plateNumber}` : 'Captured license plate'}
            className="h-48 w-full rounded-md bg-slate-900 object-contain sm:h-56"
            placeholderClassName="h-48 w-full border-slate-700 bg-slate-900 text-slate-400 sm:h-56"
            fallbackText="Plate image not available"
          />
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 bg-white p-4">
        <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Captured At">{formatDate(event.timestamp)}</Field>
          <Field label="Camera">{cameraLabel}<span className="ml-1 text-xs font-normal text-slate-500">({event.cameraId})</span></Field>
          <Field label="Direction">{event.direction || '—'}</Field>
          <Field label="Vehicle Type">{vehicleType || '—'}</Field>
          <Field label="Vehicle Confidence">{pct(event.confidence)}</Field>
          <Field label="Vehicle Color">{event.vehicleColor || 'Not available'}</Field>
          <Field label="Plate Number"><span className="font-mono">{plateNumber || '—'}</span></Field>
          <Field label="Plate Detection Confidence">{pct(plateDetectionConfidence)}</Field>
          <Field label="OCR Confidence">{pct(ocrConfidence)}</Field>
          <Field label="OCR Status"><Badge variant={statusVariant(ocrStatus)}>{ocrStatus}</Badge></Field>
          <Field label="Gate">{event.gateId || '—'}</Field>
          <Field label="Source">{event.source || '—'}</Field>
          <Field label="Track ID"><span className="font-mono text-xs">{event.trackId || '—'}</span></Field>
          <Field label="Capture ID"><span className="font-mono text-xs">{event.id}</span></Field>
          <Field label="AI Provider / Model" className="sm:col-span-1 lg:col-span-1">{event.provider} · {event.modelId}{event.modelVersion ? ` / v${event.modelVersion}` : ''}</Field>
          <Field label="Reason / Remarks" className="sm:col-span-2 lg:col-span-3">{event.reason || '—'}</Field>
          {event.plate?.error && (
            <div className="sm:col-span-2 lg:col-span-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-rose-600">OCR Error</p>
              <p className="mt-1 text-sm text-rose-700">{event.plate.error}</p>
            </div>
          )}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Vehicle Bounding Boxes</p>
          {event.boxes?.length ? (
            <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
              {event.boxes.map((box, index) => (
                <li key={index} className="font-mono">
                  {box.classLabel} {Math.round((box.confidence || 0) * 100)}% · x:{Math.round(box.x)} y:{Math.round(box.y)} w:{Math.round(box.width)} h:{Math.round(box.height)}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-slate-500">No vehicle bounding box (plate-only or classification-only result).</p>}
        </div>
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.06em] text-slate-500">Plate Bounding Boxes</p>
          {plateBoxes.length ? (
            <ul className="mt-2 space-y-1.5 text-xs text-slate-600">
              {plateBoxes.map((box, index) => (
                <li key={index} className="font-mono">
                  {box.label || 'License_Plate'} {Math.round((box.confidence || 0) * 100)}% · x:{Math.round(box.x)} y:{Math.round(box.y)} w:{Math.round(box.width)} h:{Math.round(box.height)}
                </li>
              ))}
            </ul>
          ) : <p className="mt-2 text-xs text-slate-500">No plate bounding box recorded.</p>}
        </div>
      </div>
    </div>
  )
}
