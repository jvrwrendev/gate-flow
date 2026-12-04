import { useEffect, useState } from 'react'
import { DoorClosed, DoorOpen, ShieldCheck } from 'lucide-react'
import { useApp } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { usePermissions } from '@/hooks/usePermissions'
import { BarrierGateVisual, getBarrierDisplayStatus } from '@/components/shared/BarrierGateVisual'
import { useBarrierGateTransition } from '@/hooks/useBarrierGateTransition'

export function BarrierGateSimulator() {
  const { data, setData, audit } = useApp()
  const { toast } = useToast()
  const { user: currentUser, hasPermission } = usePermissions()
  const [selectedGateId, setSelectedGateId] = useState(data.gates.some(gate => gate.id === 'GT-01') ? 'GT-01' : (data.gates[0]?.id ?? ''))
  const [confirm, setConfirm] = useState<'open' | 'close' | 'manual' | null>(null)

  const selectedGate = data.gates.find(gate => gate.id === selectedGateId) ?? data.gates[0]
  const isOnline = selectedGate?.status === 'Online'
  const canOperateGate = hasPermission('gateControl:operate')
  const closeBlocked = !!selectedGate && (selectedGate.vehiclePresenceDetected || selectedGate.safetySensorStatus !== 'Clear')

  useEffect(() => {
    if (!data.gates.some(gate => gate.id === selectedGateId)) {
      setSelectedGateId(data.gates.some(gate => gate.id === 'GT-01') ? 'GT-01' : (data.gates[0]?.id ?? ''))
    }
  }, [data.gates, selectedGateId])

  const commitBarrier = (barrier: 'OPEN' | 'CLOSED', action: string) => {
    if (!selectedGate) return
    setData(prev => ({
      ...prev,
      gates: prev.gates.map(gate => gate.id === selectedGate.id ? { ...gate, barrier, lastActivity: new Date().toISOString() } : gate),
    }))
    audit(action, 'Barrier Gates', `${selectedGate.id} by ${currentUser?.name || 'Unknown user'}`, 'Success', selectedGate.id)
    toast(barrier === 'OPEN' ? 'Barrier opened' : 'Barrier closed', 'success', selectedGate.id)
  }

  const onBlocked = (reason: string, action: string, severity: 'error' | 'info' = 'error') => {
    if (!selectedGate) return
    audit(action, 'Barrier Gates', `${selectedGate.id} by ${currentUser?.name || 'Unknown user'} - ${reason}`, severity === 'error' ? 'Failed' : 'Success', selectedGate.id)
    toast(severity === 'error' ? 'Action blocked' : 'Safety alert', severity, reason)
  }

  const { transition, open, close, onAnimationComplete, isAnimating } = useBarrierGateTransition(selectedGate, {
    canOperate: canOperateGate,
    onCommit: commitBarrier,
    onBlocked,
  })

  const displayStatus = selectedGate ? getBarrierDisplayStatus(selectedGate.barrier, transition) : 'Closed'
  const statusVariant = displayStatus === 'Open' ? 'success' : displayStatus === 'Closed' ? 'secondary' : 'warning'

  const confirmAction = () => {
    if (!selectedGate) return
    if (confirm === 'open') {
      if (selectedGate.barrier === 'OPEN') { toast('Barrier is already open', 'info', selectedGate.id); setConfirm(null); return }
      open()
    }
    if (confirm === 'close') {
      if (selectedGate.barrier === 'CLOSED') { toast('Barrier is already closed', 'info', selectedGate.id); setConfirm(null); return }
      close()
    }
    if (confirm === 'manual') {
      if (selectedGate.barrier !== 'CLOSED') { toast('Barrier is already open', 'info', selectedGate.id); setConfirm(null); return }
      open()
    }
    setConfirm(null)
  }

  return (
    <Card className="flex h-full flex-col">
      <CardHeader>
        <div>
          <CardTitle>Barrier Gate Simulator</CardTitle>
          <p className="mt-1 text-xs text-slate-500">Interactive simulated barrier control</p>
        </div>
        <Badge value={displayStatus} variant={statusVariant} />
      </CardHeader>
      <CardContent className="flex flex-1 flex-col space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Controlling: <span className="font-medium text-slate-900">{selectedGate?.name ?? 'No gate selected'} ({selectedGate?.id ?? '—'})</span>
        </div>

        {selectedGate && (
          <BarrierGateVisual
            barrier={selectedGate.barrier}
            transition={transition}
            gateName={selectedGate.name}
            onAnimationComplete={onAnimationComplete}
            className="p-3"
          />
        )}

        <div className="grid grid-cols-2 gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!isOnline || isAnimating || !canOperateGate}
            onClick={() => setConfirm(selectedGate?.barrier === 'OPEN' ? 'close' : 'open')}
          >
            {transition === 'opening' ? (
              <><DoorOpen className="h-4 w-4" /> Opening</>
            ) : transition === 'closing' ? (
              <><DoorClosed className="h-4 w-4" /> Closing</>
            ) : selectedGate?.barrier === 'OPEN' ? (
              <><DoorClosed className="h-4 w-4" /> Close</>
            ) : (
              <><DoorOpen className="h-4 w-4" /> Open</>
            )}
          </Button>
          <Button
            className="w-full"
            size="sm"
            disabled={!isOnline || isAnimating || !canOperateGate || selectedGate?.barrier !== 'CLOSED'}
            onClick={() => setConfirm('manual')}
          >
            <ShieldCheck className="h-4 w-4" />Manual Entry
          </Button>
        </div>
        {closeBlocked && selectedGate?.barrier === 'OPEN' && (
          <p className="text-xs text-amber-700">Close disabled: vehicle presence detected or safety sensor not clear.</p>
        )}
      </CardContent>

      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={open => { if (!open) setConfirm(null) }}
        title={confirm === 'open' ? 'Open barrier' : confirm === 'close' ? 'Close barrier' : 'Manual barrier entry'}
        description={
          confirm === 'close' && closeBlocked
            ? `Cannot close ${selectedGate?.name}: vehicle presence detected by safety sensor.`
            : confirm === 'manual'
              ? `This simulates a manual entry command for ${selectedGate?.name ?? 'the selected gate'}. No physical hardware will move.`
              : `This simulates a ${confirm} command for ${selectedGate?.name ?? 'the selected gate'}. No physical hardware will move.`
        }
        confirmLabel={confirm === 'open' ? 'Open Barrier' : confirm === 'close' ? 'Close Barrier' : 'Trigger Entry'}
        onConfirm={confirmAction}
      />
    </Card>
  )
}
