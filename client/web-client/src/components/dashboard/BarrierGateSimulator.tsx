import { useEffect, useState } from 'react'
import { DoorClosed, DoorOpen, ShieldCheck } from 'lucide-react'
import { useApp, gateFromApi } from '@/context/AppContext'
import { useToast } from '@/components/ui/Toast'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/Card'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { usePermissions } from '@/hooks/usePermissions'
import { BarrierGateVisual, getBarrierDisplayStatus } from '@/components/shared/BarrierGateVisual'
import { useBarrierGateTransition } from '@/hooks/useBarrierGateTransition'
import { detectionApi } from '@/services/detectionApi'

export function BarrierGateSimulator() {
  const { data, setData, audit } = useApp()
  const { toast } = useToast()
  const { user: currentUser, hasPermission } = usePermissions()
  const [selectedGateId, setSelectedGateId] = useState(data.gates[0]?.id ?? '')
  const [confirm, setConfirm] = useState<'open' | 'close' | 'manual' | null>(null)

  const selectedGate = data.gates.find(gate => gate.id === selectedGateId) ?? data.gates[0]
  const isOnline = selectedGate?.status === 'Online'
  const canOperateGate = hasPermission('gateControl:operate')
  const closeBlocked = !!selectedGate && (selectedGate.vehiclePresenceDetected || selectedGate.safetySensorStatus !== 'Clear')

  useEffect(() => {
    if (!data.gates.some(gate => gate.id === selectedGateId)) {
      setSelectedGateId(data.gates[0]?.id ?? '')
    }
  }, [data.gates, selectedGateId])

  const commitBarrier = async (barrier: 'OPEN' | 'CLOSED', action: string) => {
    if (!selectedGate) return
    const previousBarrier = selectedGate.barrier
    const previousActivity = selectedGate.lastActivity
    setData(prev => ({
      ...prev,
      gates: prev.gates.map(gate => gate.id === selectedGate.id ? { ...gate, barrier, lastActivity: new Date().toISOString() } : gate),
    }))
    try {
      const result = await detectionApi.gateAction(selectedGate.id, {
        action: barrier === 'OPEN' ? 'OPEN' : 'CLOSE',
        source: 'manual',
        actor: currentUser?.name,
      })
      if (result?.allowed === false) {
        setData(prev => ({
          ...prev,
          gates: prev.gates.map(gate => gate.id === selectedGate.id ? { ...gate, barrier: previousBarrier, lastActivity: previousActivity } : gate),
        }))
        const reason = result?.reason || 'The backend rejected the barrier command.'
        audit(action, 'Barrier Gates', `${selectedGate.id} by ${currentUser?.name || 'Unknown user'} - ${reason}`, 'Failed', selectedGate.id)
        toast('Action blocked', 'error', reason)
        return
      }
      const apiGate = result?.gate ? gateFromApi(result.gate) : null
      if (apiGate) {
        setData(prev => ({
          ...prev,
          gates: prev.gates.map(gate => gate.id === selectedGate.id ? { ...gate, ...apiGate } : gate),
        }))
      }
      audit(action, 'Barrier Gates', `${selectedGate.id} by ${currentUser?.name || 'Unknown user'}`, 'Success', selectedGate.id)
      toast(barrier === 'OPEN' ? 'Barrier opened' : 'Barrier closed', 'success', selectedGate.id)
    } catch (error: any) {
      setData(prev => ({
        ...prev,
        gates: prev.gates.map(gate => gate.id === selectedGate.id ? { ...gate, barrier: previousBarrier, lastActivity: previousActivity } : gate),
      }))
      const message = error?.message || 'Unable to send the gate command.'
      audit(action, 'Barrier Gates', `${selectedGate.id} by ${currentUser?.name || 'Unknown user'} - ${message}`, 'Failed', selectedGate.id)
      toast('Gate command failed', 'error', message)
    }
  }

  const onBlocked = (reason: string, action: string, severity: 'error' | 'info' = 'error') => {
    if (!selectedGate) return
    audit(action, 'Barrier Gates', `${selectedGate.id} by ${currentUser?.name || 'Unknown user'} - ${reason}`, severity === 'error' ? 'Failed' : 'Success', selectedGate.id)
    toast(severity === 'error' ? 'Action blocked' : 'Safety alert', severity, reason)
  }

  const { transition, open, close, onAnimationComplete, isAnimating } = useBarrierGateTransition(selectedGate, {
    canOperate: canOperateGate,
    onCommit: (barrier, action) => { void commitBarrier(barrier, action) },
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
          <CardTitle>Barrier Gate Control</CardTitle>
          <p className="mt-1 text-xs text-slate-500">Send barrier commands through the backend API</p>
        </div>
        <Badge value={displayStatus} variant={statusVariant} />
      </CardHeader>
      <CardContent className="flex flex-1 flex-col space-y-4">
        <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Controlling: <span className="font-medium text-slate-900">{selectedGate?.name ?? 'No gate selected'} ({selectedGate?.id ?? '—'})</span>
        </div>

        {selectedGate ? (
          <BarrierGateVisual
            barrier={selectedGate.barrier}
            transition={transition}
            gateName={selectedGate.name}
            onAnimationComplete={onAnimationComplete}
            className="p-3"
          />
        ) : (
          <div className="flex min-h-32 items-center justify-center rounded-lg border border-dashed border-slate-200 px-4 text-center text-sm text-slate-500">
            No gates loaded from the API.
          </div>
        )}

        <div className="grid grid-cols-2 gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={!selectedGate || !isOnline || isAnimating || !canOperateGate}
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
            disabled={!selectedGate || !isOnline || isAnimating || !canOperateGate || selectedGate?.barrier !== 'CLOSED'}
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
              ? `Send a manual-entry open command for ${selectedGate?.name ?? 'the selected gate'} through the backend API.`
              : `Send a ${confirm} command for ${selectedGate?.name ?? 'the selected gate'} through the backend API.`
        }
        confirmLabel={confirm === 'open' ? 'Open Barrier' : confirm === 'close' ? 'Close Barrier' : 'Trigger Entry'}
        onConfirm={confirmAction}
      />
    </Card>
  )
}
