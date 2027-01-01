import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, CheckCircle2, Clock3, MoreVertical, QrCode, XCircle } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { usePermissions } from '@/hooks/usePermissions'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/Dialog'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { Field, Textarea } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { DetailField, DetailGrid, DetailSection } from '@/components/shared/DetailField'
import { VehicleImage } from '@/components/shared/VehicleImage'
import { DetailPageSkeleton } from '@/components/shared/PageSkeletons'
import { applyVisitorPassAction } from '@/services/visitorPasses'

type ActionValue = 'approve' | 'reject' | 'review' | 'complete'

export function VisitorApplicationDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data, refreshRegistrationData, registrationLoading } = useApp()
  const { toast } = useToast()
  const { can } = usePermissions()
  const canReview = can('visitorApplications:manage') || can('visitorApplications:verify')
  const canApprove = can('visitorApplications:manage') || can('visitorApplications:approve')
  const canRejectAction = can('visitorApplications:manage') || can('visitorApplications:reject')
  const canComplete = can('visitorApplications:manage')
  const [confirm, setConfirm] = useState<ActionValue | null>(null)
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)

  const app = useMemo(() => data.visitorApplications.find(a => a.id === id), [data.visitorApplications, id])

  useEffect(() => {
    void refreshRegistrationData()
  }, [refreshRegistrationData])

  if (!app && registrationLoading) {
    return <DetailPageSkeleton showImage fields={12} />
  }

  if (!app) {
    return <div className="space-y-5">
      <PageHeader title="Visitor Application Not Found" description="The requested visitor application could not be found." actions={<Button variant="outline" onClick={() => navigate('/visitor-applications')}><ArrowLeft className="h-4 w-4" />Back</Button>} />
      <Card><CardContent className="py-10 text-center text-sm text-slate-500">This application may have been removed or the link is invalid.</CardContent></Card>
    </div>
  }

  const act = async () => {
    if (!confirm) return
    if ((confirm === 'review' && !canReview) || (confirm === 'approve' && !canApprove) || (confirm === 'reject' && !canRejectAction) || (confirm === 'complete' && !canComplete)) {
      toast('Permission denied', 'error', 'You are not authorized to perform this action.')
      return
    }
    const note = remarks.trim()
    if (confirm === 'reject' && note.length < 2) {
      toast('Rejection reason required', 'error', 'Enter a short reason before rejecting.')
      return
    }
    setBusy(true)
    try {
      await applyVisitorPassAction(app.id, confirm, note || undefined)
      await refreshRegistrationData()
      const labels: Record<ActionValue, string> = {
        approve: 'Visitor application approved',
        reject: 'Visitor application rejected',
        review: 'Visitor application marked under review',
        complete: 'Visitor application completed',
      }
      toast(labels[confirm], 'success')
      setConfirm(null)
      setRemarks('')
    } catch (error: any) {
      toast('Unable to update application', 'error', error?.message || 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  const actionMeta = {
    approve: { title: 'Approve application', desc: 'Add remarks before approving this visitor pass request.', label: 'Approve', variant: 'success' as const },
    reject: { title: 'Reject application', desc: 'Provide a reason for rejecting this request.', label: 'Reject', variant: 'destructive' as const },
    review: { title: 'Mark under review', desc: 'Add remarks before marking this application as under review.', label: 'Mark Under Review', variant: 'default' as const },
    complete: { title: 'Mark completed', desc: 'Add remarks before closing this visit.', label: 'Mark Completed', variant: 'default' as const },
  }

  return <div className="space-y-5">
    <PageHeader
      title="Visitor Application Details"
      description={app.reference}
      actions={<div className="flex flex-wrap items-center gap-2">
        <Badge value={app.status} />
        <Button variant="success" disabled={!canApprove || !(app.status === 'Pending' || app.status === 'Under Review')} onClick={() => setConfirm('approve')}><CheckCircle2 className="h-4 w-4" />Approve</Button>
        <Button variant="destructive" disabled={!canRejectAction || !(app.status === 'Pending' || app.status === 'Under Review')} onClick={() => setConfirm('reject')}><XCircle className="h-4 w-4" />Reject</Button>
        <Dropdown trigger={<Button size="icon" variant="ghost" aria-label="More actions" title="More actions"><MoreVertical className="h-4 w-4" /></Button>}>
          {canReview && app.status === 'Pending' && <DropdownItem onSelect={() => setConfirm('review')}><Clock3 className="h-4 w-4" />Mark Under Review</DropdownItem>}
          {canComplete && app.status === 'Approved' && <DropdownItem onSelect={() => setConfirm('complete')}><CheckCircle2 className="h-4 w-4" />Mark Completed</DropdownItem>}
          {(canReview && app.status === 'Pending' || canComplete && app.status === 'Approved') && <DropdownSeparator />}
          <DropdownItem onSelect={() => navigate('/visitor-applications')}><ArrowLeft className="h-4 w-4" />Back</DropdownItem>
        </Dropdown>
      </div>}
    />

    <div className="grid gap-5 xl:grid-cols-[340px_1fr]">
      <div className="space-y-5">
        <Card>
          <CardHeader><CardTitle>Pass & Access</CardTitle></CardHeader>
          <CardContent className="space-y-3">
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Pass Reference</p>
              <p className="mt-1 font-mono font-semibold text-slate-900">{app.reference}</p>
            </div>
            <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">QR / Plate Verification</p>
              <p className="mt-1 text-sm font-medium text-slate-900">{app.gateAccess}</p>
              {app.qrCodeValue && <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><QrCode className="h-3.5 w-3.5" />{app.qrCodeValue}</p>}
            </div>
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md border border-slate-200 p-3"><p className="text-xs text-slate-500">Currently Inside</p><p className="mt-1 font-medium">{app.currentlyInside ? 'Yes' : 'No'}</p></div>
              <div className="rounded-md border border-slate-200 p-3"><p className="text-xs text-slate-500">Status</p><div className="mt-1"><Badge value={app.status} /></div></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Application Timeline</CardTitle></CardHeader>
          <CardContent>
            {app.timeline.length === 0 ? (
              <p className="text-sm text-slate-500">No timeline events recorded.</p>
            ) : (
              <ol className="space-y-4">
                {app.timeline.map((event, i) => (
                  <li key={event.id} className="relative pl-6">
                    {i !== app.timeline.length - 1 && <span className="absolute left-[7px] top-5 h-[calc(100%-4px)] w-px bg-slate-200" />}
                    <span className="absolute left-0 top-1.5 h-3.5 w-3.5 rounded-full border-2 border-blue-600 bg-white" />
                    <p className="text-sm font-medium text-slate-900">{event.label}</p>
                    <p className="text-xs text-slate-500">{event.description}</p>
                    <p className="mt-1 text-[11px] text-slate-400">{new Date(event.timestamp).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} · {event.actor}</p>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="space-y-5">
        <Card>
          <CardHeader><CardTitle>Visitor & Request Details</CardTitle></CardHeader>
          <CardContent>
            <DetailSection>
              <DetailGrid>
                <DetailField label="Reference" value={app.reference} mono />
                <DetailField label="Status" value={<Badge value={app.status} />} />
                <DetailField label="Visitor Name" value={app.visitorName} />
                <DetailField label="Visitor Phone" value={app.visitorPhone || '—'} />
                <DetailField label="Visitor Email" value={app.visitorEmail || '—'} />
                <DetailField label="Requested By" value={app.requestedByName} />
                <DetailField label="Requester Email" value={app.requestedByEmail} />
                <DetailField label="Purpose" value={app.purpose} className="sm:col-span-2" />
              </DetailGrid>
            </DetailSection>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Vehicle & Visit Schedule</CardTitle></CardHeader>
          <CardContent>
            <VehicleImage
              src={app.vehiclePhotoUrl}
              type={app.vehicleType}
              color={app.vehicleColor}
              neutral
              className="mb-4 aspect-video w-full max-w-md"
            />
            <DetailGrid>
              <DetailField label="Vehicle Plate" value={app.vehiclePlate} mono />
              <DetailField label="Vehicle Type" value={app.vehicleType} />
              <DetailField label="Vehicle Model" value={app.vehicleModel || '—'} />
              <DetailField label="Vehicle Color" value={app.vehicleColor || '—'} />
              <DetailField label="Visit Start" value={new Date(app.visitStart).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} />
              <DetailField label="Visit End" value={new Date(app.visitEnd).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} />
              <DetailField label="Submitted" value={new Date(app.submittedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} />
              <DetailField label="Reviewed" value={app.reviewedAt ? new Date(app.reviewedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' }) : '—'} />
              <DetailField label="Remarks" value={app.remarks || '—'} className="sm:col-span-2" />
              <DetailField label="Rejection Reason" value={app.rejectionReason || '—'} className="sm:col-span-2" />
            </DetailGrid>
          </CardContent>
        </Card>
      </div>
    </div>

    <Dialog open={!!confirm} onOpenChange={(open) => { if (!open && !busy) { setConfirm(null); setRemarks('') } }}>
      <DialogContent title={confirm ? actionMeta[confirm].title : ''} description={confirm ? actionMeta[confirm].desc : ''}>
        <div className="space-y-4 p-6">
          <Field label={confirm === 'reject' ? 'Rejection reason' : 'Remarks'}>
            <Textarea value={remarks} onChange={e => setRemarks(e.target.value)} placeholder={confirm === 'reject' ? 'Enter rejection reason...' : 'Enter remarks...'} />
          </Field>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => { setConfirm(null); setRemarks('') }}>Cancel</Button>
            <Button variant={confirm ? actionMeta[confirm].variant : 'default'} loading={busy} onClick={() => void act()}>{confirm ? actionMeta[confirm].label : 'Confirm'}</Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  </div>
}
