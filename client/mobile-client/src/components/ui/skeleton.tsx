import {
  createContext,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  Animated,
  Easing,
  type LayoutChangeEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { cssInterop } from 'nativewind';
import { StyledView } from '@/src/components/ui/core';
import { cn } from '@/src/lib/utils';

const StyledAnimatedView = cssInterop(Animated.View, { className: 'style' });

const SkeletonAnimationContext = createContext<Animated.Value | null>(null);

interface SkeletonProviderProps {
  children: ReactNode;
}

/**
 * Shares one subtle shimmer animation between all skeleton elements in a screen.
 * Keeping a single loop avoids dozens of independent animations running at once.
 */
export function SkeletonProvider({ children }: SkeletonProviderProps) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(progress, {
        toValue: 1,
        duration: 1300,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    animation.start();
    return () => animation.stop();
  }, [progress]);

  return (
    <SkeletonAnimationContext.Provider value={progress}>
      {children}
    </SkeletonAnimationContext.Provider>
  );
}

function useSkeletonProgress() {
  const shared = useContext(SkeletonAnimationContext);
  const local = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (shared) return;
    const animation = Animated.loop(
      Animated.timing(local, {
        toValue: 1,
        duration: 1300,
        easing: Easing.inOut(Easing.ease),
        useNativeDriver: true,
      })
    );
    animation.start();
    return () => animation.stop();
  }, [shared, local]);

  return shared ?? local;
}

export interface SkeletonProps {
  className?: string;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({ className, style }: SkeletonProps) {
  const progress = useSkeletonProgress();
  const [width, setWidth] = useState(0);
  const highlightWidth = Math.max(48, width * 0.45);
  const translateX = progress.interpolate({
    inputRange: [0, 1],
    outputRange: [-highlightWidth, width + highlightWidth],
  });

  const handleLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    setWidth((current) => (current === next ? current : next));
  };

  return (
    <StyledAnimatedView
      className={cn('overflow-hidden rounded-xl bg-slate-200/75', className)}
      style={style}
      onLayout={handleLayout}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <StyledAnimatedView
        pointerEvents="none"
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          width: highlightWidth,
          backgroundColor: 'rgba(255, 255, 255, 0.55)',
          transform: [{ translateX }],
        }}
      />
    </StyledAnimatedView>
  );
}

export function SkeletonText({
  lines = 1,
  className,
  lineClassName,
  widths,
}: {
  lines?: number;
  className?: string;
  lineClassName?: string;
  widths?: string[];
}) {
  return (
    <StyledView className={cn('gap-2', className)}>
      {Array.from({ length: lines }).map((_, index) => (
        <Skeleton
          key={index}
          className={cn(
            'h-4 w-full rounded-md',
            lines > 1 && index === lines - 1 && 'w-2/3',
            widths?.[index],
            lineClassName
          )}
        />
      ))}
    </StyledView>
  );
}

export function SkeletonAvatar({
  size = 48,
  className,
}: {
  size?: number;
  className?: string;
}) {
  return (
    <Skeleton
      className={cn('rounded-full', className)}
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  );
}

export function SkeletonImage({
  className,
  style,
}: {
  className?: string;
  style?: StyleProp<ViewStyle>;
}) {
  return <Skeleton className={cn('w-full rounded-xl', className)} style={style} />;
}

export function SkeletonCard({
  className,
  children,
}: {
  className?: string;
  children?: ReactNode;
}) {
  return (
    <StyledView className={cn('rounded-2xl border border-border bg-card p-4', className)}>
      {children ?? (
        <StyledView className="gap-3">
          <Skeleton className="h-4 w-1/3" />
          <SkeletonText lines={2} />
        </StyledView>
      )}
    </StyledView>
  );
}

export function SkeletonList({
  count = 4,
  className,
  itemClassName,
  renderItem,
}: {
  count?: number;
  className?: string;
  itemClassName?: string;
  renderItem?: (index: number) => ReactNode;
}) {
  return (
    <StyledView className={cn('gap-3', className)}>
      {Array.from({ length: count }).map((_, index) =>
        renderItem ? (
          <StyledView key={index}>{renderItem(index)}</StyledView>
        ) : (
          <StyledView
            key={index}
            className={cn(
              'flex-row items-center gap-3 rounded-2xl border border-border bg-card p-4',
              itemClassName
            )}
          >
            <Skeleton className="h-10 w-10 rounded-xl" />
            <StyledView className="flex-1 gap-2">
              <Skeleton className="h-4 w-2/5 rounded-md" />
              <Skeleton className="h-3.5 w-3/5 rounded-md" />
            </StyledView>
            <Skeleton className="h-6 w-16 rounded-full" />
          </StyledView>
        )
      )}
    </StyledView>
  );
}

export function SkeletonTable({
  rows = 4,
  columns = 4,
  className,
}: {
  rows?: number;
  columns?: number;
  className?: string;
}) {
  const cols = Math.max(2, columns);
  return (
    <StyledView className={cn('overflow-hidden rounded-2xl border border-border bg-card', className)}>
      <StyledView className="flex-row items-center gap-3 border-b border-border bg-muted/60 px-4 py-3">
        {Array.from({ length: cols }).map((_, index) => (
          <Skeleton
            key={index}
            className={cn('h-3.5 rounded-md', index === 0 ? 'w-16' : 'flex-1')}
          />
        ))}
      </StyledView>
      {Array.from({ length: rows }).map((_, row) => (
        <StyledView
          key={row}
          className="flex-row items-center gap-3 border-b border-border/70 px-4 py-3.5 last:border-b-0"
        >
          {Array.from({ length: cols }).map((_, col) => (
            <Skeleton
              key={col}
              className={cn(
                'h-4 rounded-md',
                col === 0 ? 'w-20' : col === cols - 1 ? 'w-12' : 'flex-1'
              )}
            />
          ))}
        </StyledView>
      ))}
    </StyledView>
  );
}

export function SkeletonForm({
  fields = 5,
  className,
}: {
  fields?: number;
  className?: string;
}) {
  return (
    <StyledView className={cn('gap-4', className)}>
      {Array.from({ length: fields }).map((_, index) => (
        <StyledView key={index} className="gap-1.5">
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className="h-14 w-full rounded-xl" />
        </StyledView>
      ))}
    </StyledView>
  );
}

export function SkeletonDetailList({
  rows = 6,
  showDividers = true,
  className,
}: {
  rows?: number;
  showDividers?: boolean;
  className?: string;
}) {
  return (
    <StyledView className={cn('', className)}>
      {Array.from({ length: rows }).map((_, index) => (
        <StyledView
          key={index}
          className={cn(
            'flex-row items-center justify-between gap-4 py-3.5',
            showDividers && 'border-b border-border/50 last:border-b-0'
          )}
        >
          <Skeleton className="h-4 w-24 rounded-md" />
          <Skeleton className={cn('h-4 rounded-md', index % 3 === 0 ? 'w-28' : 'w-36')} />
        </StyledView>
      ))}
    </StyledView>
  );
}

export function SkeletonProfile({
  className,
}: {
  className?: string;
}) {
  return (
    <StyledView className={cn('gap-5 px-5 pt-4', className)}>
      <StyledView className="gap-1">
        <Skeleton className="h-8 w-48 rounded-md" />
        <Skeleton className="h-4 w-64 rounded-md" />
      </StyledView>
      <SkeletonCard className="flex-row items-center gap-4 p-4">
        <SkeletonAvatar size={80} />
        <StyledView className="flex-1 gap-2">
          <Skeleton className="h-5 w-36 rounded-md" />
          <Skeleton className="h-3.5 w-44 rounded-md" />
          <Skeleton className="h-3.5 w-28 rounded-md" />
        </StyledView>
      </SkeletonCard>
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
  );
}

export function FadeInView({
  children,
  className,
  style,
  duration = 220,
}: {
  children: ReactNode;
  className?: string;
  style?: StyleProp<ViewStyle>;
  duration?: number;
}) {
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(opacity, {
      toValue: 1,
      duration,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [opacity, duration]);

  return (
    <StyledAnimatedView className={className} style={[style, { opacity }]}>
      {children}
    </StyledAnimatedView>
  );
}
