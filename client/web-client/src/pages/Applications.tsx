import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { CheckCircle2, Eye, MoreVertical, Plus, Search, ShieldCheck, XCircle } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent } from '@/components/ui/Card'
import { DataTable } from '@/components/shared/DataTable'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/Dialog'
import { Sheet, SheetContent, SheetFooter } from '@/components/ui/Sheet'
import { Field, Input, Select, Textarea } from '@/components/ui/Field'
import { Tabs } from '@/components/ui/Tabs'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { PageHeader } from '@/components/shared/PageHeader'
import { vehicleTypes, vehicleColors } from '@/data/options'
import { usePermissions } from '@/hooks/usePermissions'
import type { Application } from '@/types'

const schema = z.object({ ownerName: z.string().min(2), email: z.string().email(), phone: z.string().min(9), plate: z.string().min(6), type: z.string(), model: z.string().min(2), color: z.string(), purpose: z.string().min(3), remarks: z.string() })
type V = z.infer<typeof schema>
type WorkflowAction = 'verify' | 'approve' | 'reject'

export function Applications() {
  const navigate = useNavigate()
  const { data, setData, audit } = useApp(); const { toast } = useToast()
  const { can, user } = usePermissions()
  const [tab, setTab] = useState('Pending Verification'); const [search, setSearch] = useState(''); const [addOpen, setAddOpen] = useState(false)
  const [confirm, setConfirm] = useState<{ id: string; action: WorkflowAction } | null>(null); const [remarks, setRemarks] = useState('')
  const form = useForm<V>({ resolver: zodResolver(schema), defaultValues: { ownerName: '', email: '', phone: '+63 ', plate: '', type: 'Sedan', model: '', color: 'White', purpose: 'Resident vehicle registration', remarks: '' } })

  const canVerify = can('applications:verify') || can('applications:manage')
  const canApprove = can('applications:approve') || can('applications:manage')
  const canReject = can('applications:reject') || can('applications:manage')
  const canCreate = can('applications:manage')

  const filtered = useMemo(() => data.applications.filter(a => a.status === tab && (!search || a.reference.toLowerCase().includes(search.toLowerCase()) || a.plate.toLowerCase().includes(search.toLowerCase()) || a.ownerName.toLowerCase().includes(search.toLowerCase()))), [data.applications, tab, search])
  const counts = {
    'Pending Verification': data.applications.filter(a => a.status === 'Pending Verification').length,
    'Pending Approval': data.applications.filter(a => a.status === 'Pending Approval').length,
    Approved: data.applications.filter(a => a.status === 'Approved').length,
    Rejected: data.applications.filter(a => a.status === 'Rejected').length,
  }

  const actorName = user?.name || 'System'
  const now = () => new Date().toISOString()

  const verify = (app: Application, remark: string) => {
    if (!canVerify) { toast('Permission denied', 'error', 'You cannot verify applications.'); return }
    setData(prev => ({ ...prev, applications: prev.applications.map(a => a.id === app.id ? { ...a, status: 'Pending Approval', remarks: remark || 'Verified. Awaiting final approval.', verifiedAt: now(), verifiedBy: actorName } : a) }))
    audit('Verified application', 'Vehicle Applications', `${app.reference} verified by ${actorName}`, 'Success', app.id)
    toast('Application verified', 'success', app.reference)
  }

  const approve = (app: Application, remark: string) => {
    if (!canApprove) { toast('Permission denied', 'error', 'You cannot approve applications.'); return }
    setData(prev => ({
      ...prev,
      applications: prev.applications.map(a => a.id === app.id ? { ...a, status: 'Approved', remarks: remark || 'Approved after review.', approvedAt: now(), approvedBy: actorName } : a),
      vehicles: prev.vehicles.some(v => v.plate === app.plate) ? prev.vehicles : [{ id: `VH-${Date.now().toString().slice(-5)}`, plate: app.plate, ownerId: app.ownerId, ownerName: app.ownerName, contact: app.phone, type: app.type, model: app.model, color: app.color, registrationDate: new Date().toISOString().slice(0, 10), status: 'Authorized' }, ...prev.vehicles],
    }))
    audit('Approved application', 'Vehicle Applications', `${app.reference} approved by ${actorName}`, 'Success', app.id)
    toast('Application approved', 'success', app.reference)
  }

  const reject = (app: Application, remark: string) => {
    if (!canReject) { toast('Permission denied', 'error', 'You cannot reject applications.'); return }
    setData(prev => ({ ...prev, applications: prev.applications.map(a => a.id === app.id ? { ...a, status: 'Rejected', remarks: remark || 'Application rejected.', rejectionReason: remark || 'Application rejected.', rejectedAt: now(), rejectedBy: actorName } : a) }))
    audit('Rejected application', 'Vehicle Applications', `${app.reference} rejected by ${actorName}`, 'Success', app.id)
    toast('Application rejected', 'error', app.reference)
  }

  const submitAdd = (values: V) => {
    if (!canCreate) { toast('Permission denied', 'error', 'You cannot create applications.'); return }
    const record: Application = { id: `APP-${Date.now().toString().slice(-4)}`, reference: `VA-2026-${Math.floor(1000 + Math.random() * 9000)}`, ownerId: `OW-${Date.now().toString().slice(-3)}`, ownerName: values.ownerName, email: values.email, phone: values.phone, plate: values.plate.toUpperCase(), type: values.type as any, model: values.model, color: values.color as any, submitted: new Date().toISOString(), status: 'Pending Verification', remarks: values.remarks, purpose: values.purpose }
    setData(prev => ({ ...prev, applications: [record, ...prev.applications] })); audit('Submitted application', 'Vehicle Applications', record.reference, 'Success', record.id); toast('Application submitted', 'success', record.reference); setAddOpen(false)
  }

  return <div className="space-y-5">
    <PageHeader title="Vehicle Applications" description="Verify, approve, or reject vehicle registration applications." actions={canCreate ? <Button onClick={() => { form.reset(); setAddOpen(true) }}><Plus className="h-4 w-4" />New Application</Button> : undefined} />
    <Card><CardContent className="space-y-4"><div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><Tabs items={[{ value: 'Pending Verification', label: 'Verification', count: counts['Pending Verification'] }, { value: 'Pending Approval', label: 'Approval', count: counts['Pending Approval'] }, { value: 'Approved', label: 'Approved', count: counts.Approved }, { value: 'Rejected', label: 'Rejected', count: counts.Rejected }]} value={tab} onChange={setTab} /><div className="relative max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search applications..." className="pl-9" /></div></div>
      <DataTable data={filtered} onRowClick={a => navigate(`/applications/${a.id}`)} columns={[
        { key: 'reference', header: 'Reference', render: a => <span className="font-mono font-semibold">{a.reference}</span>, value: a => a.reference },
        { key: 'owner', header: 'Owner', render: a => <div><p className="font-medium">{a.ownerName}</p><p className="text-xs text-slate-500">{a.email}</p></div>, value: a => a.ownerName },
        { key: 'plate', header: 'Plate', render: a => a.plate, value: a => a.plate },
        { key: 'vehicle', header: 'Vehicle', render: a => `${a.type} · ${a.color}`, value: a => a.type },
        { key: 'submitted', header: 'Submitted', render: a => new Date(a.submitted).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), value: a => a.submitted },
        { key: 'status', header: 'Status', render: a => <Badge value={a.status} /> },
        { key: 'actions', header: 'Actions', sortable: false, render: a => {
          const isActionable = a.status === 'Pending Verification' || a.status === 'Pending Approval'
          const canVerifyNow = canVerify && a.status === 'Pending Verification'
          const canApproveNow = canApprove && a.status === 'Pending Approval'
          const canRejectNow = canReject && isActionable
          return <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
            <Button size="sm" variant="success" disabled={!canApproveNow} onClick={() => setConfirm({ id: a.id, action: 'approve' })}>
              <CheckCircle2 className="h-3.5 w-3.5" />Approve
            </Button>
            <Button size="sm" variant="destructive" disabled={!canRejectNow} onClick={() => setConfirm({ id: a.id, action: 'reject' })}>
              <XCircle className="h-3.5 w-3.5" />Reject
            </Button>
            <Dropdown
              trigger={
                <Button size="icon" variant="ghost" aria-label={`More actions for ${a.reference}`} title="More actions">
                  <MoreVertical className="h-4 w-4" />
                </Button>
              }
            >
              {canVerifyNow && <DropdownItem onSelect={() => setConfirm({ id: a.id, action: 'verify' })}><ShieldCheck className="h-4 w-4" />Verify Application</DropdownItem>}
              {canVerifyNow && <DropdownSeparator />}
              <DropdownItem onSelect={() => navigate(`/applications/${a.id}`)}><Eye className="h-4 w-4" />View Details</DropdownItem>
            </Dropdown>
          </div>
        } },
      ]} />
    </CardContent></Card>
    <Sheet open={addOpen} onOpenChange={setAddOpen}>
      <SheetContent title="New Vehicle Application" description="Submit a new vehicle registration application.">
        <form onSubmit={form.handleSubmit(submitAdd)} className="flex h-full flex-col">
          <div className="flex-1 space-y-4 p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Owner Name" error={form.formState.errors.ownerName?.message}><Input {...form.register('ownerName')} /></Field>
              <Field label="Email" error={form.formState.errors.email?.message}><Input {...form.register('email')} type="email" /></Field>
              <Field label="Phone" error={form.formState.errors.phone?.message}><Input {...form.register('phone')} /></Field>
              <Field label="Plate" error={form.formState.errors.plate?.message}><Input {...form.register('plate')} /></Field>
              <Field label="Vehicle Type"><Select {...form.register('type')} options={vehicleTypes.map(v => ({ value: v, label: v }))} /></Field>
              <Field label="Color"><Select {...form.register('color')} options={vehicleColors.map(v => ({ value: v, label: v }))} /></Field>
            </div>
            <Field label="Brand / Model" error={form.formState.errors.model?.message}><Input {...form.register('model')} /></Field>
            <Field label="Purpose"><Input {...form.register('purpose')} /></Field>
            <Field label="Remarks"><Textarea {...form.register('remarks')} /></Field>
          </div>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit">Submit Application</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
    <Dialog open={!!confirm} onOpenChange={() => setConfirm(null)}><DialogContent title={confirm?.action === 'approve' ? 'Approve application' : confirm?.action === 'verify' ? 'Verify application' : 'Reject application'} description="Add review remarks before confirming."><div className="space-y-4 p-6"><Field label="Review remarks"><Textarea value={remarks} onChange={e => setRemarks(e.target.value)} placeholder="Enter remarks..." /></Field><DialogFooter><Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button><Button variant={confirm?.action === 'reject' ? 'destructive' : confirm?.action === 'approve' ? 'success' : 'default'} onClick={() => { const app = data.applications.find(a => a.id === confirm?.id); if (app && confirm) { if (confirm.action === 'approve') approve(app, remarks); else if (confirm.action === 'verify') verify(app, remarks); else reject(app, remarks) } setConfirm(null); setRemarks('') }}>{confirm?.action === 'approve' ? 'Approve' : confirm?.action === 'verify' ? 'Verify' : 'Reject'}</Button></DialogFooter></div></DialogContent></Dialog>
  </div>
}