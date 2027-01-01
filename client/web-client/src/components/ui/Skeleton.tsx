import { cn } from '@/lib/utils'

type SkeletonProps = React.HTMLAttributes<HTMLDivElement>

export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      aria-hidden="true"
      className={cn('skeleton-shimmer rounded-md bg-slate-200/70', className)}
      {...props}
    />
  )
}

export function SkeletonText({
  lines = 1,
  className,
  lineClassName,
}: {
  lines?: number
  className?: string
  lineClassName?: string
}) {
  return (
    <div className={cn('space-y-2', className)} aria-hidden="true">
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton
          key={index}
          className={cn(
            'h-3.5 w-full',
            lines > 1 && index === lines - 1 && 'w-2/3',
            lineClassName
          )}
        />
      ))}
    </div>
  )
}

export function SkeletonAvatar({ className }: { className?: string }) {
  return <Skeleton className={cn('h-10 w-10 shrink-0 rounded-full', className)} />
}

export function SkeletonImage({ className }: { className?: string }) {
  return <Skeleton className={cn('aspect-video w-full rounded-xl', className)} />
}

export function SkeletonCard({
  className,
  children,
}: {
  className?: string
  children?: React.ReactNode
}) {
  return (
    <div className={cn('rounded-xl border border-slate-200 bg-white p-5', className)} aria-hidden="true">
      {children ?? (
        <div className="space-y-3">
          <Skeleton className="h-4 w-1/3" />
          <SkeletonText lines={2} />
        </div>
      )}
    </div>
  )
}

export function SkeletonList({
  rows = 4,
  className,
}: {
  rows?: number
  className?: string
}) {
  return (
    <div className={cn('space-y-3', className)} aria-hidden="true">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-center gap-3 rounded-xl border border-slate-100 bg-white p-4"
        >
          <Skeleton className="h-10 w-10 rounded-xl" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-4 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="h-6 w-16 rounded-full" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonTable({
  rows = 5,
  columns = 6,
  showPagination = true,
  className,
}: {
  rows?: number
  columns?: number
  showPagination?: boolean
  className?: string
}) {
  const cols = Math.max(2, columns)
  return (
    <div className={cn('w-full', className)} aria-hidden="true">
      <div className="flex items-center gap-4 border-b border-slate-200 bg-slate-50/60 px-4 py-3">
        {Array.from({ length: cols }).map((_, index) => (
          <Skeleton
            key={index}
            className={cn('h-3.5', index === 0 ? 'w-20' : 'flex-1')}
          />
        ))}
      </div>
      <div>
        {Array.from({ length: rows }).map((_, row) => (
          <div
            key={row}
            className="flex items-center gap-4 border-b border-slate-100 px-4 py-3.5 last:border-0"
          >
            {Array.from({ length: cols }).map((_, col) => (
              <Skeleton
                key={col}
                className={cn('h-4', col === 0 ? 'w-24' : col === cols - 1 ? 'w-16' : 'flex-1')}
              />
            ))}
          </div>
        ))}
      </div>
      {showPagination && (
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <Skeleton className="h-3.5 w-32" />
          <div className="flex items-center gap-2">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-3.5 w-10" />
            <Skeleton className="h-8 w-8 rounded-lg" />
          </div>
        </div>
      )}
    </div>
  )
}

export function SkeletonForm({
  fields = 4,
  className,
}: {
  fields?: number
  className?: string
}) {
  return (
    <div className={cn('space-y-4', className)} aria-hidden="true">
      {Array.from({ length: fields }).map((_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-3.5 w-24" />
          <Skeleton className="h-9 w-full rounded-md" />
        </div>
      ))}
    </div>
  )
}

export function SkeletonDetailGrid({
  fields = 8,
  className,
}: {
  fields?: number
  className?: string
}) {
  return (
    <div className={cn('grid gap-4 sm:grid-cols-2', className)} aria-hidden="true">
      {Array.from({ length: fields }).map((_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="h-3 w-20" />
          <Skeleton className={cn('h-4', index % 3 === 0 ? 'w-3/5' : 'w-4/5')} />
        </div>
      ))}
    </div>
  )
}

export function SkeletonProfile({
  className,
}: {
  className?: string
}) {
  return (
    <div className={cn('grid gap-5 lg:grid-cols-[320px_1fr]', className)} aria-hidden="true">
      <SkeletonCard className="flex flex-col items-center p-6">
        <Skeleton className="h-24 w-24 rounded-full" />
        <Skeleton className="mt-4 h-5 w-36" />
        <Skeleton className="mt-2 h-3.5 w-20" />
        <Skeleton className="mt-2 h-3 w-28" />
      </SkeletonCard>
      <SkeletonCard className="p-6">
        <Skeleton className="h-4 w-36" />
        <div className="mt-5 space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-20" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
            <div className="space-y-2">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-9 w-full rounded-md" />
            </div>
          </div>
          <div className="space-y-2">
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="h-9 w-52 rounded-md" />
          </div>
          <div className="flex justify-end">
            <Skeleton className="h-9 w-32 rounded-md" />
          </div>
        </div>
      </SkeletonCard>
    </div>
  )
}
