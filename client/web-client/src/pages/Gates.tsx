import { useNavigate } from 'react-router-dom'
import { Activity, DoorClosed, DoorOpen, Edit, MoreVertical, Power, PowerOff } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { Dropdown, DropdownItem, DropdownSeparator } from '@/components/ui/Dropdown'
import { PageHeader } from '@/components/shared/PageHeader'
import { BarrierGateVisual, getBarrierDisplayStatus } from '@/components/shared/BarrierGateVisual'
import { useBarrierGateTransition } from '@/hooks/useBarrierGateTransition'
import type { Gate } from '@/types'
import { usePermissions } from '@/hooks/usePermissions'
import { cn } from '@/lib/utils'
import { gateFromApi } from '@/context/AppContext'
import { detectionApi } from '@/services/detectionApi'
import { GateCardsSkeleton } from '@/components/shared/PageSkeletons'

function GateCard({
  gate,
  canOperate,
  canManage,
  actorName,
}: {
  gate: Gate
  canOperate: boolean
  canManage: boolean
  actorName: string
}) {
  const navigate = useNavigate()
  const { setData, audit } = useApp()
  const { toast } = useToast()

  const commitBarrier = async (barrier: 'OPEN' | 'CLOSED', action: string) => {
    const previousBarrier = gate.barrier
    const previousActivity = gate.lastActivity
    setData(prev => ({
      ...prev,
      gates: prev.gates.map(g => g.id === gate.id ? { ...g, barrier, lastActivity: new Date().toISOString() } : g),
    }))

    try {
      const result = await detectionApi.gateAction(gate.id, {
        action: barrier === 'OPEN' ? 'OPEN' : 'CLOSE',
        source: 'manual',
        actor: actorName,
      })
      if (result?.allowed === false) {
        setData(prev => ({
          ...prev,
          gates: prev.gates.map(g => g.id === gate.id ? { ...g, barrier: previousBarrier, lastActivity: previousActivity } : g),
        }))
        const reason = result?.reason || 'The backend rejected the barrier command.'
        audit(action, 'Barrier Gates', `${gate.id} by ${actorName} - ${reason}`, 'Failed', gate.id)
        toast('Action blocked', 'error', reason)
        return
      }
      const apiGate = result?.gate ? gateFromApi(result.gate) : null
      if (apiGate) {
        setData(prev => ({
          ...prev,
          gates: prev.gates.map(g => g.id === gate.id ? { ...g, ...apiGate } : g),
        }))
      }
      audit(action, 'Barrier Gates', `${gate.id} by ${actorName}`, 'Success', gate.id)
      toast(action, 'success', gate.name)
    } catch (error: any) {
      setData(prev => ({
        ...prev,
        gates: prev.gates.map(g => g.id === gate.id ? { ...g, barrier: previousBarrier, lastActivity: previousActivity } : g),
      }))
      const message = error?.message || 'Unable to send the gate command.'
      audit(action, 'Barrier Gates', `${gate.id} by ${actorName} - ${message}`, 'Failed', gate.id)
      toast('Gate command failed', 'error', message)
    }
  }

  const onBlocked = (reason: string, action: string, severity: 'error' | 'info' = 'error') => {
    audit(action, 'Barrier Gates', `${gate.id} by ${actorName} - ${reason}`, severity === 'error' ? 'Failed' : 'Success', gate.id)
    toast(severity === 'error' ? 'Action blocked' : 'Safety alert', severity, reason)
  }

  const { transition, open, close, onAnimationComplete, isAnimating } = useBarrierGateTransition(gate, {
    canOperate,
    onCommit: (barrier, action) => { void commitBarrier(barrier, action) },
    onBlocked,
  })

  const displayStatus = getBarrierDisplayStatus(gate.barrier, transition)
  const closeBlocked = gate.vehiclePresenceDetected || gate.safetySensorStatus !== 'Clear'

  const reportUnsupported = (message: string) => {
    if (!canManage) {
      toast('Permission denied', 'error', 'You cannot manage barrier gates.')
      return
    }
    toast('Not available in this client', 'info', message)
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
            <DropdownItem
              disabled={!canManage}
              onSelect={() => reportUnsupported('Gate online status is controlled by backend connectivity and hardware state; it cannot be toggled from this client.')}
            >
              {gate.status === 'Online' ? <PowerOff className="h-4 w-4" /> : <Power className="h-4 w-4" />}
              {gate.status === 'Online' ? 'Disable Gate' : 'Enable Gate'}
            </DropdownItem>
            <DropdownItem
              disabled={!canManage}
              onSelect={() => reportUnsupported('The backend API does not expose a gate details update endpoint.')}
            >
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
            ['Controller', gate.controllerId || '—'],
            ['Assigned Camera', gate.cameraId || '—'],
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
  const { data, infrastructureLoading } = useApp()
  const { user: actor, hasPermission } = usePermissions()
  const canOperate = hasPermission('gateControl:operate')
  const canManage = hasPermission('gates:manage')

  return (
    <div className="space-y-5">
      <PageHeader title="Barrier Gate Management" description="Monitor and control barrier gates exposed by the backend API." />
      {infrastructureLoading && data.gates.length === 0 ? (
        <GateCardsSkeleton cards={2} />
      ) : data.gates.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center text-sm text-slate-500">
            No barrier gates are loaded from the API yet.
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          {data.gates.map(gate => (
            <GateCard
              key={gate.id}
              gate={gate}
              canOperate={canOperate}
              canManage={canManage}
              actorName={actor?.name || 'Unknown user'}
            />
          ))}
        </div>
      )}
    </div>
  )
}
