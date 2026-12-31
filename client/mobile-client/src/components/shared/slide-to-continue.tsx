import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, PanResponder, Platform, StyleSheet } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import { StyledText, StyledView } from '@/src/components/ui/core';
import { colors } from '@/src/theme/colors';

const TRACK_HEIGHT = 64;
const THUMB_SIZE = 56;
const EDGE_PADDING = 4;
const COMPLETE_THRESHOLD = 0.85;
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

interface SlideToContinueProps {
  label?: string;
  onComplete: () => void;
}

export function SlideToContinue({
  label = 'Slide to continue',
  onComplete,
}: SlideToContinueProps) {
  const [trackWidth, setTrackWidth] = useState(0);
  const travel = Math.max(trackWidth - THUMB_SIZE - EDGE_PADDING * 2, 0);

  const x = useRef(new Animated.Value(0)).current;
  const arrowNudge = useRef(new Animated.Value(0)).current;
  const completedRef = useRef(false);
  const travelRef = useRef(0);
  const currentXRef = useRef(0);
  const dragStartRef = useRef(0);
  const onCompleteRef = useRef(onComplete);
  const completeSlideRef = useRef<() => void>(() => {});

  useEffect(() => {
    travelRef.current = travel;
  }, [travel]);

  useEffect(() => {
    const listenerId = x.addListener(({ value }) => {
      currentXRef.current = value;
    });
    return () => x.removeListener(listenerId);
  }, [x]);

  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(arrowNudge, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.timing(arrowNudge, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: USE_NATIVE_DRIVER,
        }),
        Animated.delay(900),
      ])
    );
    animation.start();
    return () => animation.stop();
  }, [arrowNudge]);

  completeSlideRef.current = () => {
    if (completedRef.current) return;
    const maxTravel = travelRef.current;
    if (maxTravel <= 0) {
      Animated.spring(x, {
        toValue: 0,
        useNativeDriver: USE_NATIVE_DRIVER,
        speed: 18,
        bounciness: 5,
      }).start();
      return;
    }

    completedRef.current = true;
    arrowNudge.stopAnimation();
    Animated.timing(x, {
      toValue: maxTravel,
      duration: 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: USE_NATIVE_DRIVER,
    }).start(() => {
      onCompleteRef.current();
    });
  };

  const snapBack = () => {
    if (completedRef.current) return;
    Animated.spring(x, {
      toValue: 0,
      useNativeDriver: USE_NATIVE_DRIVER,
      speed: 18,
      bounciness: 5,
    }).start();
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !completedRef.current,
      onMoveShouldSetPanResponder: (_, gesture) =>
        !completedRef.current &&
        Math.abs(gesture.dx) > 2 &&
        Math.abs(gesture.dx) >= Math.abs(gesture.dy),
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        dragStartRef.current = currentXRef.current;
        x.stopAnimation((value) => {
          dragStartRef.current = value;
          currentXRef.current = value;
        });
      },
      onPanResponderMove: (_, gesture) => {
        if (completedRef.current) return;
        const nextPosition = Math.max(
          0,
          Math.min(dragStartRef.current + gesture.dx, travelRef.current)
        );
        x.setValue(nextPosition);
      },
      onPanResponderRelease: (_, gesture) => {
        if (completedRef.current) return;
        const finalPosition = Math.max(
          0,
          Math.min(dragStartRef.current + gesture.dx, travelRef.current)
        );
        if (
          travelRef.current > 0 &&
          finalPosition >= travelRef.current * COMPLETE_THRESHOLD
        ) {
          completeSlideRef.current();
        } else {
          snapBack();
        }
      },
      onPanResponderTerminate: () => {
        snapBack();
      },
    })
  ).current;

  const labelOpacity = x.interpolate({
    inputRange: [0, Math.max(travel * 0.55, 1)],
    outputRange: [1, 0.25],
    extrapolate: 'clamp',
  });

  const arrowTranslateX = arrowNudge.interpolate({
    inputRange: [0, 1],
    outputRange: [0, 4],
  });

  return (
    <StyledView
      className="relative w-full justify-center overflow-hidden rounded-full border border-primary/15 bg-accent"
      style={{ height: TRACK_HEIGHT }}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View
        style={{ opacity: labelOpacity }}
        className="absolute inset-0 items-center justify-center pl-7 pr-4"
      >
        <StyledText className="text-center text-[15px] font-medium text-accent-foreground">
          {label}
        </StyledText>
      </Animated.View>

      <Animated.View
        {...panResponder.panHandlers}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityHint="Slide the button to the right to continue"
        accessibilityActions={[{ name: 'increment', label: 'Continue' }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment') {
            completeSlideRef.current();
          }
        }}
        className="absolute items-center justify-center rounded-full bg-primary"
        style={[
          styles.thumb,
          {
            width: THUMB_SIZE,
            height: THUMB_SIZE,
            transform: [{ translateX: x }],
          },
        ]}
      >
        <Animated.View style={{ transform: [{ translateX: arrowTranslateX }] }}>
          <ArrowRight size={24} color={colors.white} strokeWidth={2.4} />
        </Animated.View>
      </Animated.View>
    </StyledView>
  );
}

const styles = StyleSheet.create({
  thumb: {
    left: EDGE_PADDING,
    top: (TRACK_HEIGHT - THUMB_SIZE) / 2,
    elevation: 1,
  },
});
