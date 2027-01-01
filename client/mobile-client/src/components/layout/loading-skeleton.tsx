import { StyledView } from '@/src/components/ui/core';
import { SkeletonList, SkeletonProvider } from '@/src/components/ui/skeleton';
import { cn } from '@/src/lib/utils';

export * from '@/src/components/ui/skeleton';

interface LoadingSkeletonProps {
  count?: number;
  className?: string;
}

/**
 * @deprecated Prefer the layout-matched skeletons in
 * `@/src/components/layout/screen-skeletons` so loading placeholders mirror
 * the real screen layout without shifting content.
 */
export function LoadingSkeleton({ count = 3, className }: LoadingSkeletonProps) {
  return (
    <SkeletonProvider>
      <StyledView className={cn('p-4', className)}>
        <SkeletonList count={count} />
      </StyledView>
    </SkeletonProvider>
  );
}
