import { useEffect, useMemo, useState } from 'react'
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
import { applyVehicleAction, createAdminVehicle } from '@/services/vehicles'
import type { VehicleApplicationStatus } from '@/types'

const schema = z.object({
  ownerId: z.string().min(1, 'Owner is required'),
  plate: z.string().trim().min(3, 'Plate is required'),
  type: z.string().min(1, 'Vehicle type is required'),
  brand: z.string().trim().min(1, 'Brand is required'),
  model: z.string().trim().min(1, 'Model is required'),
  color: z.string().min(1, 'Color is required'),
})
type V = z.infer<typeof schema>
type WorkflowAction = 'verify' | 'approve' | 'reject'

const TABS: VehicleApplicationStatus[] = ['Pending Verification', 'Pending Approval', 'Approved', 'Rejected']

export function Applications() {
  const navigate = useNavigate()
  const { data, refreshRegistrationData, registrationLoading } = useApp()
  const { toast } = useToast()
  const { can } = usePermissions()
  const [tab, setTab] = useState<VehicleApplicationStatus>('Pending Verification')
  const [search, setSearch] = useState('')
  const [addOpen, setAddOpen] = useState(false)
  const [confirm, setConfirm] = useState<{ id: string; action: WorkflowAction } | null>(null)
  const [remarks, setRemarks] = useState('')
  const [busy, setBusy] = useState(false)

  const form = useForm<V>({
    resolver: zodResolver(schema),
    defaultValues: { ownerId: '', plate: '', type: 'Sedan', brand: '', model: '', color: 'White' },
  })

  useEffect(() => {
    void refreshRegistrationData()
  }, [refreshRegistrationData])

  const canVerify = can('applications:verify') || can('applications:manage')
  const canApprove = can('applications:approve') || can('applications:manage')
  const canReject = can('applications:reject') || can('applications:manage')
  const canCreate = can('applications:manage')

  const filtered = useMemo(() => data.applications.filter(a =>
    a.status === tab &&
    (!search || a.reference.toLowerCase().includes(search.toLowerCase()) || a.plate.toLowerCase().includes(search.toLowerCase()) || a.ownerName.toLowerCase().includes(search.toLowerCase()))
  ), [data.applications, tab, search])

  const counts = {
    'Pending Verification': data.applications.filter(a => a.status === 'Pending Verification').length,
    'Pending Approval': data.applications.filter(a => a.status === 'Pending Approval').length,
    Approved: data.applications.filter(a => a.status === 'Approved').length,
    Rejected: data.applications.filter(a => a.status === 'Rejected').length,
  }

  const openAdd = () => {
    form.reset({ ownerId: data.owners[0]?.id || '', plate: '', type: 'Sedan', brand: '', model: '', color: 'White' })
    setAddOpen(true)
  }

  const submitAdd = async (values: V) => {
    if (!canCreate) {
      toast('Permission denied', 'error', 'You cannot create applications.')
      return
    }
    try {
      await createAdminVehicle({
        ownerId: values.ownerId,
        plateNumber: values.plate,
        type: values.type,
        brand: values.brand,
        model: values.model,
        color: values.color,
      }, 'pending_verification')
      await refreshRegistrationData()
      toast('Application submitted', 'success', `Vehicle ${values.plate.toUpperCase()} is pending verification.`)
      setAddOpen(false)
    } catch (error: any) {
      toast('Unable to submit application', 'error', error?.message || 'Please try again.')
    }
  }

  const confirmAction = async () => {
    if (!confirm) return
    if (confirm.action === 'approve' && !canApprove) {
      toast('Permission denied', 'error', 'You cannot approve applications.')
      return
    }
    if (confirm.action === 'verify' && !canVerify) {
      toast('Permission denied', 'error', 'You cannot verify applications.')
      return
    }
    if (confirm.action === 'reject' && !canReject) {
      toast('Permission denied', 'error', 'You cannot reject applications.')
      return
    }
    const note = remarks.trim()
    if (confirm.action === 'reject' && note.length < 2) {
      toast('Rejection reason required', 'error', 'Enter a short reason before rejecting.')
      return
    }
    setBusy(true)
    try {
      await applyVehicleAction(confirm.id, confirm.action, note || undefined)
      await refreshRegistrationData()
      const labels = { verify: 'Application verified', approve: 'Application approved', reject: 'Application rejected' } as const
      toast(labels[confirm.action], 'success')
      setConfirm(null)
      setRemarks('')
    } catch (error: any) {
      toast('Unable to update application', 'error', error?.message || 'Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return <div className="space-y-5">
    <PageHeader title="Vehicle Applications" description="Review and process vehicle registrations submitted from the mobile app." actions={canCreate ? <Button onClick={openAdd} disabled={data.owners.length === 0} title={data.owners.length === 0 ? 'No active mobile users available' : undefined}><Plus className="h-4 w-4" />New Application</Button> : undefined} />
    <Card><CardContent className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Tabs items={TABS.map(t => ({ value: t, label: t.replace('Pending ', ''), count: counts[t] }))} value={tab} onChange={(value) => setTab(value as VehicleApplicationStatus)} />
        <div className="relative max-w-sm"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" /><Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search applications..." className="pl-9" /></div>
      </div>
      <DataTable data={filtered} loading={registrationLoading} onRowClick={a => navigate(`/applications/${a.id}`)} emptyTitle="No applications found" emptyDescription="Vehicle registrations submitted from the mobile app will appear here." columns={[
        { key: 'reference', header: 'Reference', render: a => <span className="font-mono font-semibold">{a.reference}</span>, value: a => a.reference },
        { key: 'owner', header: 'Owner', render: a => <div><p className="font-medium">{a.ownerName}</p><p className="text-xs text-slate-500">{a.email}</p></div>, value: a => a.ownerName },
        { key: 'plate', header: 'Plate', render: a => a.plate, value: a => a.plate },
        { key: 'vehicle', header: 'Vehicle', render: a => `${[a.brand, a.model].filter(Boolean).join(' ')} · ${a.color}`, value: a => `${a.brand} ${a.model}` },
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
      <SheetContent title="New Vehicle Application" description="Register a vehicle for an active mobile user and start the verification workflow.">
        <form onSubmit={form.handleSubmit(submitAdd)} className="flex h-full flex-col">
          <div className="flex-1 space-y-4 overflow-y-auto p-6">
            <Field label="Owner" error={form.formState.errors.ownerId?.message}>
              <Select
                {...form.register('ownerId')}
                options={data.owners.map(o => ({ value: o.id, label: `${o.name} · ${o.phone || o.email}` }))}
              />
            </Field>
            <Field label="Plate Number" error={form.formState.errors.plate?.message}><Input {...form.register('plate')} placeholder="ABC 1234" /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Vehicle Type" error={form.formState.errors.type?.message}><Select {...form.register('type')} options={vehicleTypes.map(v => ({ value: v, label: v }))} /></Field>
              <Field label="Vehicle Color" error={form.formState.errors.color?.message}><Select {...form.register('color')} options={vehicleColors.map(v => ({ value: v, label: v }))} /></Field>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Brand" error={form.formState.errors.brand?.message}><Input {...form.register('brand')} placeholder="Toyota" /></Field>
              <Field label="Model" error={form.formState.errors.model?.message}><Input {...form.register('model')} placeholder="Vios" /></Field>
            </div>
          </div>
          <SheetFooter>
            <Button type="button" variant="outline" onClick={() => setAddOpen(false)}>Cancel</Button>
            <Button type="submit" loading={form.formState.isSubmitting}>Submit Application</Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>

    <Dialog open={!!confirm} onOpenChange={(open) => { if (!open && !busy) { setConfirm(null); setRemarks('') } }}>
      <DialogContent
        title={confirm?.action === 'approve' ? 'Approve application' : confirm?.action === 'verify' ? 'Verify application' : 'Reject application'}
        description={confirm?.action === 'reject' ? 'Provide a reason for rejecting this application.' : 'Add review remarks before confirming.'}
      >
        <div className="space-y-4 p-6">
          <Field label={confirm?.action === 'reject' ? 'Rejection reason' : 'Review remarks'}>
            <Textarea value={remarks} onChange={e => setRemarks(e.target.value)} placeholder={confirm?.action === 'reject' ? 'Enter rejection reason...' : 'Enter remarks...'} />
          </Field>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => { setConfirm(null); setRemarks('') }}>Cancel</Button>
            <Button
              variant={confirm?.action === 'reject' ? 'destructive' : confirm?.action === 'approve' ? 'success' : 'default'}
              loading={busy}
              onClick={() => void confirmAction()}
            >
              {confirm?.action === 'approve' ? 'Approve' : confirm?.action === 'verify' ? 'Verify' : 'Reject'}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  </div>
}
