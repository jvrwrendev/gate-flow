import { useEffect, useRef } from 'react';
import { Animated, Easing, Image, View } from 'react-native';

const logo = require('@/assets/app-image/logo.png');

export function AppLoadingScreen() {
  const pulse = useRef(new Animated.Value(0)).current;
  const spin = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 900,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );
    const spinAnimation = Animated.loop(
      Animated.timing(spin, {
        toValue: 1,
        duration: 900,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    pulseAnimation.start();
    spinAnimation.start();

    return () => {
      pulseAnimation.stop();
      spinAnimation.stop();
    };
  }, [pulse, spin]);

  const logoScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.98, 1.02],
  });
  const logoOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.82, 1],
  });
  const rotation = spin.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View
      className="flex-1 items-center justify-center bg-background"
      accessibilityRole="progressbar"
      accessibilityLabel="Loading GATEGUARD"
    >
      <Animated.View
        style={{
          opacity: logoOpacity,
          transform: [{ scale: logoScale }],
        }}
      >
        <Image
          source={logo}
          style={{ width: 168, height: 112 }}
          resizeMode="contain"
          accessibilityLabel="GATEGUARD logo"
        />
      </Animated.View>

      <Animated.View
        style={{
          marginTop: 24,
          width: 28,
          height: 28,
          borderRadius: 14,
          borderWidth: 3,
          borderColor: '#DCEBFA',
          borderTopColor: '#087FE8',
          transform: [{ rotate: rotation }],
        }}
      />
    </View>
  );
}
