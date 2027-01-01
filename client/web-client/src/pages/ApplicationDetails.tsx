import { ArrowLeft, CheckCircle2, MoreVertical, ShieldCheck, XCircle } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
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
import { usePermissions } from '@/hooks/usePermissions'
import { applyVehicleAction } from '@/services/vehicles'

type WorkflowAction = 'verify' | 'approve' | 'reject'

export function ApplicationDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data, refreshRegistrationData, registrationLoading } = useApp()
  const { toast } = useToast()
  const { can } = usePermissions()
  const [confirm, setConfirm] = useState<WorkflowAction | null>(null)
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)

  const app = useMemo(() => data.applications.find(a => a.id === id), [data.applications, id])
  const canVerify = can('applications:verify') || can('applications:manage')
  const canApprove = can('applications:approve') || can('applications:manage')
  const canReject = can('applications:reject') || can('applications:manage')

  useEffect(() => {
    void refreshRegistrationData()
  }, [refreshRegistrationData])

  if (!app && registrationLoading) {
    return <DetailPageSkeleton showImage fields={13} />
  }

  if (!app) {
    return (
      <div className="space-y-5">
        <PageHeader title="Application Not Found" description="The requested application could not be found." actions={<Button variant="outline" onClick={() => navigate('/applications')}><ArrowLeft className="h-4 w-4" />Back</Button>} />
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">This application may have been removed or the link is invalid.</CardContent></Card>
      </div>
    )
  }

  const isActionable = app.status === 'Pending Verification' || app.status === 'Pending Approval'
  const canVerifyNow = canVerify && app.status === 'Pending Verification'
  const canApproveNow = canApprove && app.status === 'Pending Approval'
  const canRejectNow = canReject && isActionable

  const confirmAction = async () => {
    if (!confirm) return
    if (confirm === 'approve' && !canApprove) { toast('Permission denied', 'error', 'You cannot approve applications.'); return }
    if (confirm === 'verify' && !canVerify) { toast('Permission denied', 'error', 'You cannot verify applications.'); return }
    if (confirm === 'reject' && !canReject) { toast('Permission denied', 'error', 'You cannot reject applications.'); return }
    const note = remarks.trim()
    if (confirm === 'reject' && note.length < 2) {
      toast('Rejection reason required', 'error', 'Enter a short reason before rejecting.')
      return
    }
    setBusy(true)
    try {
      await applyVehicleAction(app.id, confirm, note || undefined)
      await refreshRegistrationData()
      const labels = { verify: 'Application verified', approve: 'Application approved', reject: 'Application rejected' } as const
      toast(labels[confirm], 'success', `Application ${app.reference} was updated.`)
      setConfirm(null)
      setRemarks('')
    } catch (error: any) {
      toast('Unable to update application', 'error', error?.message || 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title={app.reference}
        description={`${app.ownerName} · ${app.plate}`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Badge value={app.status} />
            <Button variant="success" disabled={!canApproveNow} onClick={() => setConfirm('approve')}><CheckCircle2 className="h-4 w-4" />Approve</Button>
            <Button variant="destructive" disabled={!canRejectNow} onClick={() => setConfirm('reject')}><XCircle className="h-4 w-4" />Reject</Button>
            <Dropdown
              trigger={
                <Button size="icon" variant="ghost" aria-label="More actions" title="More actions">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              }
            >
              {canVerifyNow && <DropdownItem onSelect={() => setConfirm('verify')}><ShieldCheck className="h-4 w-4" />Verify Application</DropdownItem>}
              {canVerifyNow && <DropdownSeparator />}
              <DropdownItem onSelect={() => navigate('/applications')}><ArrowLeft className="h-4 w-4" />Back</DropdownItem>
            </Dropdown>
          </div>
        }
      />

      <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
        <Card>
          <CardHeader><CardTitle>Vehicle Preview</CardTitle></CardHeader>
          <CardContent>
            <VehicleImage src={app.photoUrl} type={app.type} color={app.color} neutral className="aspect-[4/3] w-full" />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Application Information</CardTitle></CardHeader>
          <CardContent>
            <DetailSection>
              <DetailGrid>
                <DetailField label="Reference" value={app.reference} mono />
                <DetailField label="Status" value={<Badge value={app.status} />} />
                <DetailField label="Submitted" value={new Date(app.submitted).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} />
                <DetailField label="Owner" value={app.ownerName} />
                <DetailField label="Email" value={app.email} />
                <DetailField label="Phone" value={app.phone} />
                <DetailField label="Plate" value={app.plate} />
                <DetailField label="Type" value={app.type} />
                <DetailField label="Brand" value={app.brand || '—'} />
                <DetailField label="Model" value={app.model} />
                <DetailField label="Color" value={app.color} />
                <DetailField label="Purpose" value={app.purpose || 'Vehicle registration'} />
                <DetailField label="Remarks" value={app.remarks || '—'} />
                <DetailField label="Rejection Reason" value={app.rejectionReason || '—'} />
              </DetailGrid>
            </DetailSection>
          </CardContent>
        </Card>
      </div>

      <Dialog open={!!confirm} onOpenChange={(open) => { if (!open && !busy) { setConfirm(null); setRemarks('') } }}>
        <DialogContent
          title={confirm === 'approve' ? 'Approve application' : confirm === 'verify' ? 'Verify application' : 'Reject application'}
          description={confirm === 'reject' ? 'Provide a reason for rejecting this application.' : 'Add review remarks before confirming.'}
        >
          <div className="space-y-4 p-6">
            <Field label={confirm === 'reject' ? 'Rejection reason' : 'Review remarks'}>
              <Textarea value={remarks} onChange={e => setRemarks(e.target.value)} placeholder={confirm === 'reject' ? 'Enter rejection reason...' : 'Enter remarks...'} />
            </Field>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => { setConfirm(null); setRemarks('') }}>Cancel</Button>
              <Button
                variant={confirm === 'reject' ? 'destructive' : confirm === 'approve' ? 'success' : 'default'}
                loading={busy}
                onClick={() => void confirmAction()}
              >
                {confirm === 'approve' ? 'Approve' : confirm === 'verify' ? 'Verify' : 'Reject'}
              </Button>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
