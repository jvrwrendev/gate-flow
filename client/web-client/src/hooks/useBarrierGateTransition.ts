import { useCallback, useEffect, useRef, useState } from 'react'
import type { Gate } from '@/types'
import type { BarrierTransition } from '@/components/shared/BarrierGateVisual'

export function useBarrierGateTransition(gate: Gate | undefined, opts: {
  canOperate: boolean
  onCommit: (barrier: 'OPEN' | 'CLOSED', action: string) => void
  onBlocked?: (reason: string, action: string, severity?: 'error' | 'info') => void
}) {
  const [transition, setTransition] = useState<BarrierTransition>('idle')
  const transitionRef = useRef<BarrierTransition>('idle')
  const gateRef = useRef(gate)
  const optsRef = useRef(opts)
  const reopenNotifiedRef = useRef(false)
  gateRef.current = gate
  optsRef.current = opts

  const set = useCallback((t: BarrierTransition) => {
    transitionRef.current = t
    setTransition(t)
    if (t === 'idle') reopenNotifiedRef.current = false
  }, [])

  useEffect(() => {
    const g = gate
    if (transition === 'closing' && g && (g.vehiclePresenceDetected || g.safetySensorStatus !== 'Clear')) {
      if (!reopenNotifiedRef.current) {
        reopenNotifiedRef.current = true
        optsRef.current.onBlocked?.('Obstruction detected while closing. Reopening barrier.', 'Barrier reopen triggered (safety sensor)', 'info')
      }
      set('opening')
    }
  }, [transition, gate, gate?.vehiclePresenceDetected, gate?.safetySensorStatus, set])

  const open = useCallback(() => {
    const g = gateRef.current
    if (!g || !optsRef.current.canOperate || g.status === 'Offline' || transitionRef.current !== 'idle') return
    if (g.barrier === 'OPEN') return
    set('opening')
  }, [set])

  const close = useCallback(() => {
    const g = gateRef.current
    if (!g || !optsRef.current.canOperate || g.status === 'Offline' || transitionRef.current !== 'idle') return
    if (g.barrier === 'CLOSED') return
    if (g.vehiclePresenceDetected || g.safetySensorStatus !== 'Clear') {
      optsRef.current.onBlocked?.('Vehicle presence detected. Gate cannot close.', 'Blocked gate close (safety sensor)', 'error')
      return
    }
    set('closing')
  }, [set])

  const onAnimationComplete = useCallback(() => {
    const g = gateRef.current
    const t = transitionRef.current
    if (!g) { set('idle'); return }
    if (t === 'opening') {
      set('idle')
      if (g.barrier !== 'OPEN') optsRef.current.onCommit('OPEN', 'Opened barrier')
    } else if (t === 'closing') {
      if (g.vehiclePresenceDetected || g.safetySensorStatus !== 'Clear') {
        if (!reopenNotifiedRef.current) {
          reopenNotifiedRef.current = true
          optsRef.current.onBlocked?.('Obstruction detected while closing. Reopening barrier.', 'Barrier reopen triggered (safety sensor)', 'info')
        }
        set('opening')
        return
      }
      set('idle')
      if (g.barrier !== 'CLOSED') optsRef.current.onCommit('CLOSED', 'Closed barrier')
    }
  }, [set])

  return { transition, open, close, onAnimationComplete, isAnimating: transition !== 'idle' }
}
