import { motion } from 'framer-motion'
import { cn } from '@/lib/utils'
import type { Gate } from '@/types'

export type BarrierTransition = 'idle' | 'opening' | 'closing'

export function getBarrierDisplayStatus(barrier: Gate['barrier'], transition: BarrierTransition) {
  if (transition === 'opening') return 'Opening'
  if (transition === 'closing') return 'Closing'
  return barrier === 'OPEN' ? 'Open' : 'Closed'
}

export function BarrierGateVisual({
  barrier,
  transition,
  gateName,
  className,
  onAnimationComplete,
}: {
  barrier: Gate['barrier']
  transition: BarrierTransition
  gateName: string
  className?: string
  onAnimationComplete?: () => void
}) {
  const isOpen = barrier === 'OPEN'
  const targetAngle = transition === 'opening' ? -90 : transition === 'closing' ? 0 : isOpen ? -90 : 0
  const status = getBarrierDisplayStatus(barrier, transition)
  const id = gateName.replace(/[^a-zA-Z0-9]/g, '') || 'gate'
  const pivotX = 72
  const pivotY = 168

  return (
    <div className={cn('overflow-hidden rounded-lg border border-slate-200 bg-white', className)}>
      <svg viewBox="0 -40 340 232" className="mx-auto block h-[220px] w-full max-w-[420px]" role="img" aria-label={`${gateName} barrier ${status.toLowerCase()}`}>
        <defs>
          <pattern id={`stripes-${id}`} patternUnits="userSpaceOnUse" width="20" height="20" patternTransform="rotate(45)">
            <rect width="10" height="20" fill="#dc2626" />
            <rect x="10" width="10" height="20" fill="#ffffff" />
          </pattern>
          <linearGradient id={`housing-${id}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#fb923c" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
        </defs>

        <rect x="0" y="-40" width="340" height="232" fill="#f8fafc" />
        <rect x="0" y="182" width="340" height="10" fill="#e2e8f0" />
        <line x1="0" y1="182" x2="340" y2="182" stroke="#cbd5e1" strokeWidth="1.5" />
        <rect x="132" y="186" width="30" height="3" rx="1.5" fill="#94a3b8" opacity="0.45" />
        <rect x="180" y="186" width="30" height="3" rx="1.5" fill="#94a3b8" opacity="0.45" />
        <rect x="228" y="186" width="30" height="3" rx="1.5" fill="#94a3b8" opacity="0.45" />

        {/* Housing */}
        <rect x="40" y="108" width="48" height="74" rx="7" fill={`url(#housing-${id})`} stroke="#c2410c" strokeWidth="1.5" />
        <rect x="47" y="117" width="34" height="15" rx="4" fill="#fff7ed" opacity="0.95" />
        <circle cx="55" cy="124.5" r="2.3" fill="#22c55e" />
        <circle cx="64" cy="124.5" r="2.3" fill={transition === 'idle' ? '#94a3b8' : '#f59e0b'} />
        <circle cx="73" cy="124.5" r="2.3" fill="#ef4444" />
        <rect x="49" y="140" width="30" height="3" rx="1.5" fill="#fdba74" />
        <rect x="49" y="147" width="30" height="3" rx="1.5" fill="#fdba74" />
        <rect x="49" y="154" width="30" height="3" rx="1.5" fill="#fdba74" />

        {/* Pivot mount */}
        <circle cx={pivotX} cy={pivotY} r="12" fill="#334155" stroke="#1e293b" strokeWidth="1.5" />

        {/* Barrier arm */}
        <g transform={`translate(${pivotX} ${pivotY})`}>
          <motion.g
            initial={false}
            animate={{ rotate: targetAngle }}
            transition={{ duration: 0.9, ease: [0.22, 1, 0.36, 1] }}
            onAnimationComplete={onAnimationComplete}
          >
            <g transform={`translate(${-pivotX} ${-pivotY})`}>
              <rect x={pivotX - 10} y={pivotY - 7} width="215" height="14" rx="7" fill={`url(#stripes-${id})`} stroke="#94a3b8" strokeWidth="1" />
              <rect x={pivotX - 10} y={pivotY - 7} width="215" height="14" rx="7" fill="none" stroke="#64748b" strokeOpacity="0.2" />
              <rect x={pivotX + 189} y={pivotY - 9} width="14" height="18" rx="4" fill="#ef4444" stroke="#b91c1c" strokeWidth="1" />
              <circle cx={pivotX} cy={pivotY} r="4.5" fill="#64748b" />
            </g>
          </motion.g>
        </g>

        {/* Pivot cap */}
        <circle cx={pivotX} cy={pivotY} r="7.5" fill="#475569" stroke="#334155" strokeWidth="1.5" />
        <circle cx={pivotX} cy={pivotY} r="3" fill="#cbd5e1" />
      </svg>
    </div>
  )
}
