import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Activity, DoorClosed, DoorOpen, Edit, MoreVertical, Power, PowerOff } from 'lucide-react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Dialog, DialogContent, DialogFooter } from '@/components/ui/Dialog'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { Field, Input, Select } from '@/components/ui/Field'
import { PageHeader } from '@/components/shared/PageHeader'
import { BarrierGateVisual, getBarrierDisplayStatus } from '@/components/shared/BarrierGateVisual'
import { useBarrierGateTransition } from '@/hooks/useBarrierGateTransition'
import type { Gate } from '@/types'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'

const schema = z.object({
  name: z.string().min(2, 'Name is required'),
  location: z.string().min(2, 'Location is required'),
  controllerId: z.string().min(2, 'Controller ID is required'),
  cameraId: z.string().min(1, 'Camera is required'),
})

type GateForm = z.infer<typeof schema>

function GateCard({
  gate,
  canOperate,
  canManage,
  actorName,
  onEdit,
}: {
  gate: Gate
  canOperate: boolean
  canManage: boolean
  actorName: string
  onEdit: (gate: Gate) => void
}) {
  const navigate = useNavigate()
  const { setData, audit } = useApp()
  const { toast } = useToast()

  const commitBarrier = (barrier: 'OPEN' | 'CLOSED', action: string) => {
    setData(prev => ({
      ...prev,
      gates: prev.gates.map(g => g.id === gate.id ? { ...g, barrier, lastActivity: new Date().toISOString() } : g),
    }))
    audit(action, 'Barrier Gates', `${gate.id} by ${actorName}`, 'Success', gate.id)
    toast(action, 'success', gate.name)
  }

  const onBlocked = (reason: string, action: string, severity: 'error' | 'info' = 'error') => {
    audit(action, 'Barrier Gates', `${gate.id} by ${actorName} - ${reason}`, severity === 'error' ? 'Failed' : 'Success', gate.id)
    toast(severity === 'error' ? 'Action blocked' : 'Safety alert', severity, reason)
  }

  const { transition, open, close, onAnimationComplete, isAnimating } = useBarrierGateTransition(gate, {
    canOperate,
    onCommit: commitBarrier,
    onBlocked,
  })

  const displayStatus = getBarrierDisplayStatus(gate.barrier, transition)
  const closeBlocked = gate.vehiclePresenceDetected || gate.safetySensorStatus !== 'Clear'

  const toggleOnline = () => {
    if (!canManage) { toast('Permission denied', 'error'); return }
    const next = gate.status === 'Online' ? 'Offline' : 'Online'
    setData(prev => ({ ...prev, gates: prev.gates.map(g => g.id === gate.id ? { ...g, status: next, lastActivity: new Date().toISOString() } : g) }))
    audit(`${next === 'Online' ? 'Enabled' : 'Disabled'} gate`, 'Barrier Gates', `${gate.id} by ${actorName}`, 'Success', gate.id)
    toast(next === 'Online' ? 'Gate enabled' : 'Gate disabled', 'success', gate.name)
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader className="pb-2">
        <div className="min-w-0">
          <CardTitle className="text-base">{gate.name}</CardTitle>
          <p className="mt-0.5 text-xs text-slate-500">{gate.location}</p>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <Badge value={gate.status} />
          <Dropdown
            trigger={
              <Button size="icon" variant="ghost" aria-label={`More actions for ${gate.name}`} title="More actions">
                <MoreVertical className="h-4 w-4" />
              </Button>
            }
          >
            <DropdownItem onSelect={() => navigate(`/gates/${gate.id}`)}>
              <Activity className="h-4 w-4" />View Activity
            </DropdownItem>
            <DropdownSeparator />
            <DropdownItem disabled={!canManage || isAnimating} onSelect={toggleOnline}>
              {gate.status === 'Online' ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
              {gate.status === 'Online' ? 'Disable Gate' : 'Enable Gate'}
            </DropdownItem>
            <DropdownItem disabled={!canManage} onSelect={() => onEdit(gate)}>
              <Edit className="h-4 w-4" />Edit Gate
            </DropdownItem>
          </Dropdown>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-2.5 pt-0">
        <BarrierGateVisual
          barrier={gate.barrier}
          transition={transition}
          gateName={gate.name}
          onAnimationComplete={onAnimationComplete}
        />

        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={gate.status === 'Offline' || !canOperate || isAnimating || gate.barrier === 'OPEN'}
            onClick={open}
          >
            <DoorOpen className="h-4 w-4" />{transition === 'opening' ? 'Opening...' : 'Open'}
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={gate.status === 'Offline' || !canOperate || isAnimating || gate.barrier === 'CLOSED' || closeBlocked}
            onClick={close}
          >
            <DoorClosed className="h-4 w-4" />{transition === 'closing' ? 'Closing...' : 'Close'}
          </Button>
        </div>

        <div className="flex flex-wrap gap-1.5">
          <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600">Barrier: <span className={displayStatus === 'Open' ? 'ml-1 text-emerald-700' : displayStatus === 'Closed' ? 'ml-1 text-slate-800' : 'ml-1 text-amber-700'}>{displayStatus}</span></span>
          <span className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-600">Mode: <span className="ml-1 text-slate-800">{gate.mode}</span></span>
          <span className={cn('inline-flex items-center rounded-md border px-2 py-1 text-[11px] font-medium', gate.safetySensorStatus === 'Clear' ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700')}>Sensor: {gate.safetySensorStatus}</span>
          <span className={cn('inline-flex items-center rounded-md border px-2 py-1 text-[11px] font-medium', gate.vehiclePresenceDetected ? 'border-amber-200 bg-amber-50 text-amber-700' : 'border-slate-200 bg-slate-50 text-slate-600')}>Vehicle: {gate.vehiclePresenceDetected ? 'Detected' : 'Clear'}</span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {([
            ['Today\'s Entries', String(gate.entriesToday)],
            ['Last Activity', new Date(gate.lastActivity).toLocaleString('en-PH', { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })],
            ['Controller', gate.controllerId],
            ['Assigned Camera', gate.cameraId],
          ] as const).map(([label, value]) => (
            <div key={label} className="rounded-md border border-slate-100 bg-slate-50/70 px-3 py-2">
              <p className="text-[11px] font-semibold uppercase tracking-[.08em] text-slate-500">{label}</p>
              <p className="mt-0.5 text-sm font-medium text-slate-900">{value}</p>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function Gates() {
  const { data, setData, audit } = useApp()
  const { toast } = useToast()
  const { user: actor, hasPermission } = usePermissions()
  const canOperate = hasPermission('gateControl:operate')
  const canManage = hasPermission('gates:manage')
  const [editingGate, setEditingGate] = useState<Gate | null>(null)
  const form = useForm<GateForm>({
    resolver: zodResolver(schema),
    defaultValues: { name: '', location: '', controllerId: '', cameraId: '' },
  })

  const openEdit = (gate: Gate) => {
    setEditingGate(gate)
    form.reset({ name: gate.name, location: gate.location, controllerId: gate.controllerId, cameraId: gate.cameraId })
  }

  const onEditSubmit = (values: GateForm) => {
    if (!editingGate) return
    if (!canManage) { toast('Permission denied', 'error'); return }
    setData(prev => ({
      ...prev,
      gates: prev.gates.map(g => g.id === editingGate.id ? { ...g, ...values, lastActivity: new Date().toISOString() } : g),
    }))
    audit('Updated gate', 'Barrier Gates', `${editingGate.id} by ${actor?.name || 'Unknown user'}`, 'Success', editingGate.id)
    toast('Gate updated', 'success', values.name)
    setEditingGate(null)
  }

  const cameraOptions = data.cameras.map(c => ({ value: c.id, label: `${c.id} · ${c.name}` }))

  return (
    <div className="space-y-5">
      <PageHeader title="Barrier Gate Management" description="Monitor and manage barrier gate operations." />
      <div className="grid gap-4 lg:grid-cols-2">
        {data.gates.map(gate => (
          <GateCard
            key={gate.id}
            gate={gate}
            canOperate={canOperate}
            canManage={canManage}
            actorName={actor?.name || 'Unknown user'}
            onEdit={openEdit}
          />
        ))}
      </div>

      <Dialog open={!!editingGate} onOpenChange={(open) => !open && setEditingGate(null)}>
        <DialogContent title="Edit Gate" description="Update barrier gate details.">
          <form onSubmit={form.handleSubmit(onEditSubmit)} className="space-y-4 p-6">
            <Field label="Gate Name" error={form.formState.errors.name?.message}><Input {...form.register('name')} /></Field>
            <Field label="Location" error={form.formState.errors.location?.message}><Input {...form.register('location')} /></Field>
            <Field label="Controller ID" error={form.formState.errors.controllerId?.message}><Input {...form.register('controllerId')} /></Field>
            <Field label="Assigned Camera" error={form.formState.errors.cameraId?.message}>
              <Select {...form.register('cameraId')} options={cameraOptions} />
            </Field>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditingGate(null)}>Cancel</Button>
              <Button type="submit">Save Changes</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  )
}
