import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';
import { CheckCircle2, X } from 'lucide-react-native';
import { StyledPressable, StyledText, StyledView } from '@/src/components/ui/core';

interface TopToastProps {
  visible: boolean;
  title: string;
  message?: string;
  onDismiss: () => void;
  duration?: number;
}

export function TopToast({
  visible,
  title,
  message,
  onDismiss,
  duration = 3200,
}: TopToastProps) {
  const dismissRef = useRef(onDismiss);
  dismissRef.current = onDismiss;
  const translateY = useRef(new Animated.Value(-18)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!visible) return;

    translateY.setValue(-18);
    opacity.setValue(0);
    Animated.parallel([
      Animated.timing(translateY, {
        toValue: 0,
        duration: 260,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(opacity, {
        toValue: 1,
        duration: 200,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      }),
    ]).start();

    const timer = setTimeout(() => dismissRef.current(), duration);
    return () => clearTimeout(timer);
  }, [visible, duration, translateY, opacity]);

  if (!visible) return null;

  return (
    <Animated.View
      style={{
        opacity,
        transform: [{ translateY }],
      }}
    >
      <StyledView
        className="flex-row items-center gap-3 rounded-2xl border border-emerald-200 bg-white px-4 py-3.5"
        style={{
          shadowColor: '#0F172A',
          shadowOffset: { width: 0, height: 8 },
          shadowOpacity: 0.14,
          shadowRadius: 18,
          elevation: 8,
        }}
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
      >
        <StyledView className="h-10 w-10 items-center justify-center rounded-full bg-emerald-50">
          <CheckCircle2 size={21} color="#059669" />
        </StyledView>
        <StyledView className="flex-1">
          <StyledText className="text-[15px] font-semibold text-foreground">{title}</StyledText>
          {message ? (
            <StyledText className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
              {message}
            </StyledText>
          ) : null}
        </StyledView>
        <StyledPressable
          onPress={onDismiss}
          accessibilityRole="button"
          accessibilityLabel="Dismiss notification"
          hitSlop={10}
          className="h-8 w-8 items-center justify-center rounded-full bg-slate-100 active:bg-slate-200"
        >
          <X size={16} color="#475569" />
        </StyledPressable>
      </StyledView>
    </Animated.View>
  );
}
