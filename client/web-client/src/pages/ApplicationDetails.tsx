import { ArrowLeft, CheckCircle2, MoreVertical, ShieldCheck, XCircle } from 'lucide-react'
import { useMemo, useState } from 'react'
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
import { usePermissions } from '@/hooks/usePermissions'
import type { Application } from '@/types'

type WorkflowAction = 'verify' | 'approve' | 'reject'

export function ApplicationDetails() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const { data, setData, audit } = useApp()
  const { toast } = useToast()
  const { can, user } = usePermissions()
  const [confirm, setConfirm] = useState<WorkflowAction | null>(null)
  const [remarks, setRemarks] = useState('')

  const app = useMemo(() => data.applications.find(a => a.id === id), [data.applications, id])
  const canVerify = can('applications:verify') || can('applications:manage')
  const canApprove = can('applications:approve') || can('applications:manage')
  const canReject = can('applications:reject') || can('applications:manage')
  const actorName = user?.name || 'System'
  const now = () => new Date().toISOString()

  if (!app) {
    return (
      <div className="space-y-5">
        <PageHeader title="Application Not Found" description="The requested application could not be found." actions={<Button variant="outline" onClick={() => navigate('/applications')}><ArrowLeft className="h-4 w-4" />Back</Button>} />
        <Card><CardContent className="py-10 text-center text-sm text-slate-500">This application may have been removed or the link is invalid.</CardContent></Card>
      </div>
    )
  }

  const verify = (record: Application, remark: string) => {
    if (!canVerify) { toast('Permission denied', 'error'); return }
    setData(prev => ({ ...prev, applications: prev.applications.map(a => a.id === record.id ? { ...a, status: 'Pending Approval', remarks: remark || 'Verified. Awaiting final approval.', verifiedAt: now(), verifiedBy: actorName } : a) }))
    audit('Verified application', 'Vehicle Applications', `${record.reference} verified by ${actorName}`, 'Success', record.id)
    toast('Application verified', 'success', record.reference)
  }

  const approve = (record: Application, remark: string) => {
    if (!canApprove) { toast('Permission denied', 'error'); return }
    setData(prev => ({
      ...prev,
      applications: prev.applications.map(a => a.id === record.id ? { ...a, status: 'Approved', remarks: remark || 'Approved after review.', approvedAt: now(), approvedBy: actorName } : a),
      vehicles: prev.vehicles.some(v => v.plate === record.plate) ? prev.vehicles : [{ id: `VH-${Date.now().toString().slice(-5)}`, plate: record.plate, ownerId: record.ownerId, ownerName: record.ownerName, contact: record.phone, type: record.type, model: record.model, color: record.color, registrationDate: new Date().toISOString().slice(0, 10), status: 'Authorized' }, ...prev.vehicles],
    }))
    audit('Approved application', 'Vehicle Applications', `${record.reference} approved by ${actorName}`, 'Success', record.id)
    toast('Application approved', 'success', record.reference)
  }

  const reject = (record: Application, remark: string) => {
    if (!canReject) { toast('Permission denied', 'error'); return }
    setData(prev => ({ ...prev, applications: prev.applications.map(a => a.id === record.id ? { ...a, status: 'Rejected', remarks: remark || 'Application rejected.', rejectionReason: remark || 'Application rejected.', rejectedAt: now(), rejectedBy: actorName } : a) }))
    audit('Rejected application', 'Vehicle Applications', `${record.reference} rejected by ${actorName}`, 'Success', record.id)
    toast('Application rejected', 'error', record.reference)
  }

  const isActionable = app.status === 'Pending Verification' || app.status === 'Pending Approval'
  const canVerifyNow = canVerify && app.status === 'Pending Verification'
  const canApproveNow = canApprove && app.status === 'Pending Approval'
  const canRejectNow = canReject && isActionable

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

      <Card>
        <CardHeader><CardTitle>Application Information</CardTitle></CardHeader>
        <CardContent>
          <DetailSection>
            <DetailGrid>
              <DetailField label="Reference" value={app.reference} mono />
              <DetailField label="Status" value={<Badge value={app.status} />} />
              <DetailField label="Submitted" value={new Date(app.submitted).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })} />
              <DetailField label="Purpose" value={app.purpose} />
              <DetailField label="Owner" value={app.ownerName} />
              <DetailField label="Email" value={app.email} />
              <DetailField label="Phone" value={app.phone} />
              <DetailField label="Plate" value={app.plate} />
              <DetailField label="Type" value={app.type} />
              <DetailField label="Model" value={app.model} />
              <DetailField label="Color" value={app.color} />
              <DetailField label="Verified By" value={app.verifiedBy || '—'} />
              <DetailField label="Approved By" value={app.approvedBy || '—'} />
              <DetailField label="Rejected By" value={app.rejectedBy || '—'} />
              <DetailField label="Remarks" value={app.remarks || '—'} />
            </DetailGrid>
          </DetailSection>
        </CardContent>
      </Card>

      <Dialog open={!!confirm} onOpenChange={() => setConfirm(null)}>
        <DialogContent title={confirm === 'approve' ? 'Approve application' : confirm === 'verify' ? 'Verify application' : 'Reject application'} description="Add review remarks before confirming.">
          <div className="space-y-4 p-6">
            <Field label="Review remarks">
              <Textarea value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Enter remarks..." />
            </Field>
            <DialogFooter>
              <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
              <Button
                variant={confirm === 'reject' ? 'destructive' : confirm === 'approve' ? 'success' : 'default'}
                onClick={() => {
                  if (confirm === 'approve') approve(app, remarks)
                  else if (confirm === 'verify') verify(app, remarks)
                  else if (confirm === 'reject') reject(app, remarks)
                  setConfirm(null)
                  setRemarks('')
                }}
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