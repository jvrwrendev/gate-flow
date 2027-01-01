import { StyledView } from '@/src/components/ui/core';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import {
  Skeleton,
  SkeletonAvatar,
  SkeletonCard,
  SkeletonDetailList,
  SkeletonProvider,
  SkeletonText,
} from '@/src/components/ui/skeleton';
import { cn } from '@/src/lib/utils';

export function DashboardSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="gap-6 px-5 pb-4 pt-4">
        <StyledView className="flex-row items-start justify-between gap-3">
          <StyledView className="flex-1 gap-2">
            <Skeleton className="h-8 w-[72%] rounded-lg" />
            <Skeleton className="h-4 w-56 rounded-md" />
          </StyledView>
          <StyledView className="flex-row items-center gap-2.5">
            <Skeleton className="h-11 w-11 rounded-2xl" />
            <SkeletonAvatar size={48} />
          </StyledView>
        </StyledView>

        <StyledView className="overflow-hidden rounded-3xl bg-secondary p-5">
          <StyledView className="flex-row items-start justify-between gap-3">
            <StyledView className="flex-1 flex-row items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-2xl bg-white/15" />
              <StyledView className="flex-1 gap-2">
                <Skeleton className="h-3 w-24 rounded-md bg-white/15" />
                <Skeleton className="h-5 w-40 rounded-md bg-white/20" />
              </StyledView>
            </StyledView>
            <Skeleton className="h-7 w-24 rounded-full bg-white/15" />
          </StyledView>

          <Skeleton className="mt-4 h-4 w-3/4 rounded-md bg-white/15" />

          <StyledView className="mt-5 flex-row items-end justify-between border-t border-white/10 pt-4">
            <StyledView className="flex-1 gap-2 pr-3">
              <Skeleton className="h-3 w-28 rounded-md bg-white/15" />
              <Skeleton className="h-7 w-36 rounded-md bg-white/20" />
              <Skeleton className="h-3.5 w-40 rounded-md bg-white/15" />
            </StyledView>
            <Skeleton className="h-10 w-10 rounded-full bg-white/15" />
          </StyledView>

          <StyledView className="mt-5 flex-row items-center border-t border-white/10 pt-4">
            {Array.from({ length: 3 }).map((_, index) => (
              <StyledView
                key={index}
                className={cn('flex-1 items-center gap-1.5', index > 0 && 'border-l border-white/15')}
              >
                <Skeleton className="h-6 w-10 rounded-md bg-white/20" />
                <Skeleton className="h-3 w-16 rounded-md bg-white/15" />
              </StyledView>
            ))}
          </StyledView>
        </StyledView>

        <StyledView className="gap-3">
          <Skeleton className="h-5 w-32 rounded-md" />
          <StyledView className="gap-2.5">
            {Array.from({ length: 2 }).map((_, row) => (
              <StyledView key={row} className="flex-row gap-2.5">
                {Array.from({ length: 2 }).map((_, col) => (
                  <StyledView
                    key={col}
                    className="h-[50px] flex-1 flex-row items-center gap-2 rounded-xl border border-border bg-card px-2.5"
                  >
                    <Skeleton className="h-7 w-7 rounded-lg" />
                    <Skeleton className="h-4 flex-1 rounded-md" />
                  </StyledView>
                ))}
              </StyledView>
            ))}
          </StyledView>
        </StyledView>

        <StyledView className="gap-3">
          <StyledView className="flex-row items-center justify-between">
            <Skeleton className="h-5 w-36 rounded-md" />
            <Skeleton className="h-4 w-16 rounded-md" />
          </StyledView>
          <SkeletonCard className="gap-4 p-4">
            <StyledView className="flex-row items-center gap-4">
              <StyledView className="flex-row items-center gap-2.5">
                <Skeleton className="h-2.5 w-2.5 rounded-full" />
                <StyledView className="gap-1.5">
                  <Skeleton className="h-3 w-12 rounded-md" />
                  <Skeleton className="h-5 w-8 rounded-md" />
                </StyledView>
              </StyledView>
              <StyledView className="h-8 w-px bg-border" />
              <StyledView className="flex-row items-center gap-2.5">
                <Skeleton className="h-2.5 w-2.5 rounded-full" />
                <StyledView className="gap-1.5">
                  <Skeleton className="h-3 w-10 rounded-md" />
                  <Skeleton className="h-5 w-8 rounded-md" />
                </StyledView>
              </StyledView>
              <Skeleton className="ml-auto h-3 w-20 rounded-md" />
            </StyledView>
            <Skeleton className="h-[190px] w-full rounded-xl" />
          </SkeletonCard>
        </StyledView>

        <StyledView className="gap-3">
          <StyledView className="flex-row items-center justify-between">
            <Skeleton className="h-5 w-36 rounded-md" />
            <Skeleton className="h-4 w-14 rounded-md" />
          </StyledView>
          <SkeletonCard className="p-0 px-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <StyledView
                key={index}
                className="flex-row items-start gap-3 border-b border-border py-4 last:border-b-0"
              >
                <Skeleton className="mt-0.5 h-10 w-10 rounded-xl" />
                <StyledView className="flex-1 gap-2">
                  <StyledView className="flex-row items-start justify-between gap-3">
                    <StyledView className="gap-1.5">
                      <Skeleton className="h-4 w-28 rounded-md" />
                      <Skeleton className="h-3.5 w-20 rounded-md" />
                    </StyledView>
                    <Skeleton className="h-6 w-16 rounded-full" />
                  </StyledView>
                  <Skeleton className="h-3.5 w-24 rounded-md" />
                  <Skeleton className="h-3.5 w-32 rounded-md" />
                </StyledView>
              </StyledView>
            ))}
          </SkeletonCard>
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}

export function VehicleListSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="gap-5 px-5 pt-4">
        <StyledView className="flex-row items-start justify-between gap-3">
          <StyledView className="flex-1 gap-2">
            <Skeleton className="h-8 w-44 rounded-lg" />
            <Skeleton className="h-4 w-60 rounded-md" />
          </StyledView>
          <Skeleton className="h-11 w-20 rounded-xl" />
        </StyledView>

        <StyledView className="flex-row gap-2">
          {[64, 76, 92, 88].map((width, index) => (
            <Skeleton key={index} className="h-9 rounded-full" style={{ width }} />
          ))}
        </StyledView>

        <StyledView className="gap-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <StyledView
              key={index}
              className="flex-row items-center gap-3.5 rounded-2xl border border-border bg-card p-3"
            >
              <Skeleton className="h-[92px] w-[104px] rounded-xl" />
              <StyledView className="flex-1 gap-2">
                <StyledView className="flex-row items-start justify-between gap-2">
                  <Skeleton className="h-5 w-28 rounded-md" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </StyledView>
                <Skeleton className="h-4 w-36 rounded-md" />
                <Skeleton className="h-3.5 w-16 rounded-md" />
                <StyledView className="mt-0.5 flex-row items-center justify-between">
                  <Skeleton className="h-3.5 w-24 rounded-md" />
                  <Skeleton className="h-4 w-4 rounded-md" />
                </StyledView>
              </StyledView>
            </StyledView>
          ))}
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}

export function VehicleDetailSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="px-5 pt-4">
        <StyledView className="mb-5 gap-3">
          <StyledView className="flex-row items-center justify-between">
            <Skeleton className="h-11 w-20 rounded-md" />
            <Skeleton className="h-10 w-24 rounded-xl" />
          </StyledView>
          <StyledView className="gap-1.5">
            <Skeleton className="h-8 w-52 rounded-lg" />
            <Skeleton className="h-4 w-64 rounded-md" />
          </StyledView>
        </StyledView>

        <Skeleton className="mb-6 h-[220px] w-full rounded-2xl" />

        <StyledView className="mb-5 gap-2">
          <StyledView className="flex-row items-start justify-between gap-3">
            <Skeleton className="h-7 w-40 rounded-lg" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </StyledView>
          <Skeleton className="h-4 w-48 rounded-md" />
        </StyledView>

        <StyledView className="mb-5 flex-row border-b border-border/60">
          <StyledView className="mr-6 pb-3">
            <Skeleton className="h-4 w-16 rounded-md" />
          </StyledView>
          <StyledView className="mr-6 pb-3">
            <Skeleton className="h-4 w-28 rounded-md" />
          </StyledView>
        </StyledView>

        <StyledView>
          {Array.from({ length: 6 }).map((_, index) => (
            <StyledView
              key={index}
              className="flex-row items-center justify-between gap-4 border-b border-border/50 py-3.5 last:border-b-0"
            >
              <StyledView className="flex-row items-center gap-2">
                <Skeleton className="h-4 w-4 rounded-md" />
                <Skeleton className="h-4 w-24 rounded-md" />
              </StyledView>
              <Skeleton className={cn('h-4 rounded-md', index % 2 === 0 ? 'w-28' : 'w-36')} />
            </StyledView>
          ))}
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}

export function VehicleFormFooterSkeleton() {
  return (
    <SkeletonProvider>
      <BottomActionBar>
        <StyledView className="flex-row gap-3">
          <Skeleton className="h-14 flex-1 rounded-xl" />
          <Skeleton className="h-14 rounded-xl" style={{ flex: 1.4 }} />
        </StyledView>
      </BottomActionBar>
    </SkeletonProvider>
  );
}

export function VehicleFormSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="px-5 pt-4">
        <StyledView className="mb-6 gap-3">
          <Skeleton className="h-11 w-20 rounded-md" />
          <StyledView className="gap-1.5">
            <Skeleton className="h-8 w-48 rounded-lg" />
            <Skeleton className="h-4 w-64 rounded-md" />
          </StyledView>
        </StyledView>

        <StyledView className="gap-4">
          <StyledView className="gap-1.5">
            <Skeleton className="h-4 w-28 rounded-md" />
            <StyledView className="items-center gap-2 rounded-xl border border-dashed border-input px-4 py-5">
              <Skeleton className="h-12 w-12 rounded-full" />
              <Skeleton className="mt-1 h-4 w-32 rounded-md" />
              <Skeleton className="h-3.5 w-56 rounded-md" />
              <StyledView className="mt-3 w-full flex-row gap-3">
                <Skeleton className="h-14 flex-1 rounded-xl" />
                <Skeleton className="h-14 flex-1 rounded-xl" />
              </StyledView>
            </StyledView>
          </StyledView>

          {Array.from({ length: 5 }).map((_, index) => (
            <StyledView key={index} className="gap-1.5">
              <Skeleton className="h-4 w-24 rounded-md" />
              <Skeleton className="h-14 w-full rounded-xl" />
            </StyledView>
          ))}
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}

export function HistorySkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="gap-5 px-5 pt-4">
        <StyledView className="gap-1.5">
          <Skeleton className="h-8 w-44 rounded-lg" />
          <Skeleton className="h-4 w-56 rounded-md" />
        </StyledView>

        <StyledView className="flex-row gap-2">
          {[64, 80, 76].map((width, index) => (
            <Skeleton key={index} className="h-9 rounded-full" style={{ width }} />
          ))}
        </StyledView>

        <StyledView className="gap-3">
          {Array.from({ length: 5 }).map((_, index) => (
            <StyledView
              key={index}
              className="flex-row items-start gap-3 rounded-2xl border border-border bg-card p-4"
            >
              <Skeleton className="mt-0.5 h-10 w-10 rounded-xl" />
              <StyledView className="flex-1 gap-2">
                <StyledView className="flex-row items-start justify-between gap-3">
                  <StyledView className="gap-1.5">
                    <Skeleton className="h-4 w-28 rounded-md" />
                    <Skeleton className="h-3.5 w-24 rounded-md" />
                  </StyledView>
                  <Skeleton className="h-6 w-16 rounded-full" />
                </StyledView>
                <Skeleton className="h-3.5 w-24 rounded-md" />
                <Skeleton className="h-3.5 w-36 rounded-md" />
              </StyledView>
            </StyledView>
          ))}
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}

export function NotificationsSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="gap-5 px-5 pt-4">
        <StyledView className="gap-1.5">
          <Skeleton className="h-8 w-40 rounded-lg" />
          <Skeleton className="h-4 w-64 rounded-md" />
        </StyledView>

        <StyledView className="gap-3">
          {Array.from({ length: 4 }).map((_, index) => (
            <StyledView
              key={index}
              className="flex-row items-start gap-3 rounded-2xl border border-border bg-card p-4"
            >
              <Skeleton className="mt-0.5 h-10 w-10 rounded-xl" />
              <StyledView className="flex-1 gap-2">
                <StyledView className="flex-row items-start justify-between gap-3">
                  <Skeleton className="h-4 w-44 rounded-md" />
                  <Skeleton className="mt-1 h-2.5 w-2.5 rounded-full" />
                </StyledView>
                <SkeletonText lines={2} lineClassName="h-3.5 rounded-md" />
                <Skeleton className="h-3.5 w-20 rounded-md" />
              </StyledView>
            </StyledView>
          ))}
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}

export function VisitorListSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="gap-5 px-5 pt-4">
        <StyledView className="gap-3">
          <StyledView className="flex-row items-center justify-between">
            <Skeleton className="h-11 w-20 rounded-md" />
            <Skeleton className="h-11 w-20 rounded-xl" />
          </StyledView>
          <StyledView className="gap-1.5">
            <Skeleton className="h-8 w-44 rounded-lg" />
            <Skeleton className="h-4 w-64 rounded-md" />
          </StyledView>
        </StyledView>

        <StyledView className="gap-3">
          {Array.from({ length: 3 }).map((_, index) => (
            <StyledView
              key={index}
              className="flex-row items-center justify-between rounded-2xl border border-border bg-card p-4"
            >
              <StyledView className="flex-1 gap-2">
                <StyledView className="flex-row flex-wrap items-center gap-2">
                  <Skeleton className="h-4 w-36 rounded-md" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </StyledView>
                <Skeleton className="h-3.5 w-28 rounded-md" />
                <Skeleton className="h-3.5 w-48 rounded-md" />
              </StyledView>
              <Skeleton className="h-5 w-5 rounded-md" />
            </StyledView>
          ))}
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}

export function VisitorDetailSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="px-5 pt-4">
        <StyledView className="mb-5 gap-3">
          <Skeleton className="h-11 w-20 rounded-md" />
          <StyledView className="gap-1.5">
            <Skeleton className="h-8 w-56 rounded-lg" />
            <Skeleton className="h-4 w-60 rounded-md" />
          </StyledView>
        </StyledView>

        <StyledView className="mb-6 items-center">
          <Skeleton className="h-20 w-20 rounded-full" />
          <Skeleton className="mt-4 h-7 w-44 rounded-lg" />
          <Skeleton className="mt-3 h-6 w-20 rounded-full" />
        </StyledView>

        <SkeletonCard className="mb-4 p-4">
          <SkeletonDetailList rows={9} showDividers={false} className="gap-1" />
        </SkeletonCard>

        <Skeleton className="h-14 w-full rounded-xl" />
      </StyledView>
    </SkeletonProvider>
  );
}

export function ProfileSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="gap-5 px-5 pt-4">
        <StyledView className="gap-1.5">
          <Skeleton className="h-8 w-56 rounded-lg" />
          <Skeleton className="h-4 w-64 rounded-md" />
        </StyledView>

        <StyledView className="flex-row items-center gap-4 rounded-2xl border border-border bg-card p-4">
          <SkeletonAvatar size={80} />
          <StyledView className="flex-1 gap-2">
            <Skeleton className="h-5 w-36 rounded-md" />
            <Skeleton className="h-3.5 w-44 rounded-md" />
            <Skeleton className="h-3.5 w-28 rounded-md" />
          </StyledView>
        </StyledView>

        {Array.from({ length: 3 }).map((_, section) => (
          <StyledView key={section} className="gap-2">
            <Skeleton className="ml-1 h-4 w-24 rounded-md" />
            <SkeletonCard className="gap-4 p-4">
              {Array.from({ length: section === 0 ? 2 : section === 1 ? 1 : 2 }).map((_, row) => (
                <StyledView key={row} className="flex-row items-center gap-3">
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <StyledView className="flex-1 gap-2">
                    <Skeleton className="h-4 w-40 rounded-md" />
                    <Skeleton className="h-3.5 w-52 rounded-md" />
                  </StyledView>
                  <Skeleton className="h-4 w-4 rounded-md" />
                </StyledView>
              ))}
            </SkeletonCard>
          </StyledView>
        ))}
      </StyledView>
    </SkeletonProvider>
  );
}

export function AuthBootstrapSkeleton() {
  return (
    <SkeletonProvider>
      <StyledView className="flex-1 items-center justify-center bg-background px-8">
        <Skeleton className="h-16 w-16 rounded-2xl" />
        <Skeleton className="mt-5 h-6 w-40 rounded-md" />
        <Skeleton className="mt-2 h-4 w-56 rounded-md" />
        <StyledView className="mt-8 w-full max-w-[320px] gap-3">
          <Skeleton className="h-14 w-full rounded-xl" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </StyledView>
      </StyledView>
    </SkeletonProvider>
  );
}
