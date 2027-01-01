import { Skeleton, SkeletonCard, SkeletonDetailGrid, SkeletonForm, SkeletonImage, SkeletonTable, SkeletonText } from '@/components/ui/Skeleton'

export function PageHeaderSkeleton({ actions = true }: { actions?: boolean }) {
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between" aria-hidden="true">
      <div className="space-y-2">
        <Skeleton className="h-7 w-56 max-w-[70vw]" />
        <Skeleton className="h-4 w-80 max-w-[80vw]" />
      </div>
      {actions && (
        <div className="flex items-center gap-2">
          <Skeleton className="h-9 w-24 rounded-md" />
          <Skeleton className="h-9 w-28 rounded-md" />
        </div>
      )}
    </div>
  )
}

export function ListPageSkeleton({
  columns = 7,
  rows = 5,
  filters = true,
}: {
  columns?: number
  rows?: number
  filters?: boolean
}) {
  return (
    <div className="space-y-5" aria-hidden="true">
      <PageHeaderSkeleton />
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="space-y-4 p-4">
          {filters && (
            <div className="flex flex-col gap-3 lg:flex-row">
              <Skeleton className="h-9 flex-1 rounded-md" />
              <Skeleton className="h-9 w-full rounded-md lg:w-40" />
              <Skeleton className="h-9 w-full rounded-md lg:w-40" />
            </div>
          )}
          <SkeletonTable rows={rows} columns={columns} />
        </div>
      </div>
    </div>
  )
}

export function DetailPageSkeleton({
  showImage = false,
  imageAspect = 'aspect-[4/3]',
  fields = 10,
}: {
  showImage?: boolean
  imageAspect?: string
  fields?: number
}) {
  return (
    <div className="space-y-5 animate-fade-in" aria-hidden="true">
      <PageHeaderSkeleton />
      {showImage ? (
        <div className="grid gap-5 xl:grid-cols-[320px_1fr]">
          <SkeletonCard>
            <Skeleton className="h-4 w-32" />
            <Skeleton className={`mt-4 w-full rounded-lg ${imageAspect}`} />
          </SkeletonCard>
          <div className="space-y-5">
            <SkeletonCard>
              <Skeleton className="h-4 w-44" />
              <SkeletonDetailGrid className="mt-5" fields={fields} />
            </SkeletonCard>
            <SkeletonCard>
              <Skeleton className="h-4 w-40" />
              <SkeletonDetailGrid className="mt-5" fields={4} />
            </SkeletonCard>
          </div>
        </div>
      ) : (
        <SkeletonCard>
          <Skeleton className="h-4 w-44" />
          <SkeletonDetailGrid className="mt-5" fields={fields} />
        </SkeletonCard>
      )}
    </div>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-4 animate-fade-in" aria-hidden="true">
      <div className="grid gap-4 xl:grid-cols-[7fr_3fr]">
        <div className="space-y-4">
          <SkeletonCard className="p-0">
            <div className="flex items-center justify-between gap-3 border-b border-slate-100 p-5">
              <div className="space-y-2">
                <Skeleton className="h-5 w-48" />
                <Skeleton className="h-3.5 w-64 max-w-[60vw]" />
              </div>
              <Skeleton className="h-6 w-20 rounded-full" />
            </div>
            <div className="p-3">
              <Skeleton className="aspect-video min-h-[280px] w-full rounded-xl xl:min-h-[360px]" />
            </div>
          </SkeletonCard>

          <SkeletonCard>
            <div className="flex items-center justify-between gap-3">
              <div className="space-y-2">
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-3 w-48" />
              </div>
              <Skeleton className="h-6 w-24 rounded-full" />
            </div>
            <Skeleton className="mt-4 h-56 w-full rounded-lg xl:h-60" />
          </SkeletonCard>
        </div>

        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-2 gap-2">
            {Array.from({ length: 4 }).map((_, index) => (
              <SkeletonCard key={index} className="p-4">
                <div className="flex items-center justify-between gap-2">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-5 w-5 rounded-md" />
                </div>
                <Skeleton className="mt-3 h-6 w-12" />
                <Skeleton className="mt-2 h-3 w-16" />
              </SkeletonCard>
            ))}
          </div>
          <SkeletonCard className="flex-1">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="mt-4 h-48 w-full rounded-xl" />
          </SkeletonCard>
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        {Array.from({ length: 2 }).map((_, index) => (
          <SkeletonCard key={index}>
            <Skeleton className="h-4 w-52" />
            <Skeleton className="mt-4 h-48 w-full rounded-lg xl:h-52" />
          </SkeletonCard>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[2fr_1fr]">
        <SkeletonCard className="p-0">
          <div className="border-b border-slate-100 p-5">
            <Skeleton className="h-4 w-44" />
          </div>
          <SkeletonTable rows={4} columns={5} showPagination={false} />
        </SkeletonCard>
        <div className="space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <SkeletonCard key={index}>
              <Skeleton className="h-4 w-36" />
              <div className="mt-4 space-y-2.5">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            </SkeletonCard>
          ))}
        </div>
      </div>

      <SkeletonCard className="p-0">
        <div className="border-b border-slate-100 p-5">
          <Skeleton className="h-4 w-52" />
        </div>
        <SkeletonTable rows={4} columns={5} showPagination={false} />
      </SkeletonCard>
    </div>
  )
}

export function SettingsPageSkeleton() {
  return (
    <div className="grid gap-5 lg:grid-cols-2" aria-hidden="true">
      {Array.from({ length: 2 }).map((_, index) => (
        <SkeletonCard key={index}>
          <Skeleton className="h-4 w-44" />
          <div className="mt-5 space-y-4">
            <SkeletonForm fields={index === 0 ? 3 : 2} />
            <div className="flex items-center justify-between gap-4 rounded-lg border border-slate-100 p-3">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-40" />
                <Skeleton className="h-3 w-full" />
              </div>
              <Skeleton className="h-6 w-11 rounded-full" />
            </div>
          </div>
        </SkeletonCard>
      ))}
    </div>
  )
}

export function AIModelsSkeleton() {
  return (
    <div className="space-y-5" aria-hidden="true">
      <SkeletonCard>
        <div className="flex items-center justify-between gap-3">
          <div className="space-y-2">
            <Skeleton className="h-4 w-48" />
            <Skeleton className="h-3 w-72 max-w-[70vw]" />
          </div>
          <Skeleton className="h-6 w-24 rounded-full" />
        </div>
        <div className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="rounded-lg border border-slate-100 bg-slate-50/70 p-3">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="mt-2 h-4 w-24" />
            </div>
          ))}
        </div>
        <Skeleton className="mt-4 h-24 w-full rounded-lg" />
        <Skeleton className="mt-3 h-3 w-3/4" />
      </SkeletonCard>
      <SkeletonCard>
        <Skeleton className="h-4 w-40" />
        <div className="mt-4 space-y-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <div key={index} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 p-4">
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-48" />
                <Skeleton className="h-3 w-64 max-w-full" />
              </div>
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
          ))}
        </div>
      </SkeletonCard>
    </div>
  )
}

export function GateCardsSkeleton({ cards = 2 }: { cards?: number }) {
  return (
    <div className="grid gap-4 lg:grid-cols-2" aria-hidden="true">
      {Array.from({ length: cards }).map((_, index) => (
        <SkeletonCard key={index}>
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-2">
              <Skeleton className="h-4 w-36" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-6 w-20 rounded-full" />
          </div>
          <Skeleton className="mt-4 aspect-[16/7] w-full rounded-xl" />
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-8 w-20 rounded-md" />
            <Skeleton className="h-8 w-20 rounded-md" />
          </div>
          <div className="mt-3 flex gap-2">
            <Skeleton className="h-6 w-24 rounded-md" />
            <Skeleton className="h-6 w-24 rounded-md" />
            <Skeleton className="h-6 w-24 rounded-md" />
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {Array.from({ length: 4 }).map((_, cell) => (
              <Skeleton key={cell} className="h-14 w-full rounded-md" />
            ))}
          </div>
        </SkeletonCard>
      ))}
    </div>
  )
}

export function DetailWithImagesSkeleton({ images = 3 }: { images?: number }) {
  return (
    <div className="space-y-5 animate-fade-in" aria-hidden="true">
      <PageHeaderSkeleton />
      <SkeletonCard>
        <Skeleton className="h-4 w-40" />
        <div className="mt-5 space-y-6">
          <SkeletonDetailGrid fields={6} />
          <div>
            <Skeleton className="mb-3 h-4 w-40" />
            <div className="grid gap-4 sm:grid-cols-3">
              {Array.from({ length: images }).map((_, index) => (
                <div key={index} className="space-y-2">
                  <Skeleton className="h-3 w-24" />
                  <SkeletonImage className="aspect-[4/3]" />
                </div>
              ))}
            </div>
          </div>
          <div className="flex gap-2 border-t border-slate-100 pt-4">
            <Skeleton className="h-9 w-24 rounded-md" />
            <Skeleton className="h-9 w-24 rounded-md" />
          </div>
        </div>
      </SkeletonCard>
    </div>
  )
}

export function ReportsSkeleton() {
  return (
    <div className="space-y-5 animate-fade-in" aria-hidden="true">
      <PageHeaderSkeleton />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <SkeletonCard key={index} className="p-5">
            <Skeleton className="h-3.5 w-24" />
            <Skeleton className="mt-3 h-7 w-16" />
          </SkeletonCard>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <SkeletonCard className="p-5">
          <div className="flex flex-col gap-4 border-b border-slate-100 pb-4 lg:flex-row lg:items-end lg:justify-between">
            <div className="space-y-2">
              <Skeleton className="h-5 w-56" />
              <Skeleton className="h-3.5 w-72 max-w-full" />
            </div>
            <Skeleton className="h-9 w-56 rounded-md" />
          </div>
          <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="space-y-2">
                <Skeleton className="h-3.5 w-14" />
                <Skeleton className="h-9 w-full rounded-md" />
              </div>
            ))}
          </div>
          <Skeleton className="mt-4 h-12 w-full rounded-lg" />
          <Skeleton className="mt-4 h-72 w-full rounded-lg" />
        </SkeletonCard>
        <SkeletonCard className="p-5">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="mt-2 h-3.5 w-48 max-w-full" />
          <Skeleton className="mt-4 h-72 w-full rounded-lg" />
          <div className="mt-4 space-y-2 border-t border-slate-100 pt-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-4 w-full" />
            ))}
          </div>
        </SkeletonCard>
      </div>
      <SkeletonCard className="p-5">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="mt-2 h-3.5 w-64 max-w-full" />
        <div className="mt-5 flex flex-col items-center gap-5 sm:flex-row">
          <Skeleton className="h-56 w-56 rounded-full" />
          <div className="grid w-full flex-1 grid-cols-2 gap-3 sm:grid-cols-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-4 w-full" />
            ))}
          </div>
        </div>
      </SkeletonCard>
    </div>
  )
}

export function DetectionDetailSkeleton() {
  return (
    <div className="space-y-5 animate-fade-in" aria-hidden="true">
      <PageHeaderSkeleton />
      <SkeletonCard>
        <div className="border-b border-slate-100 pb-4">
          <Skeleton className="h-4 w-40" />
        </div>
        <div className="mt-4 grid gap-5 lg:grid-cols-2">
          <Skeleton className="aspect-video w-full rounded-lg" />
          <div className="space-y-4">
            <SkeletonDetailGrid fields={6} />
            <SkeletonText lines={3} />
          </div>
        </div>
      </SkeletonCard>
    </div>
  )
}
