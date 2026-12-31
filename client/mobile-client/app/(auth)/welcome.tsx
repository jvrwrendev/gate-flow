import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import * as Haptics from 'expo-haptics';
import { ShieldCheck } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyledImage, StyledText, StyledView } from '@/src/components/ui/core';
import { Screen } from '@/src/components/layout/screen';
import { SlideToContinue } from '@/src/components/shared/slide-to-continue';
import { colors } from '@/src/theme/colors';

const logo = require('@/assets/app-image/logo.png');
const USE_NATIVE_DRIVER = Platform.OS !== 'web';

export default function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const introOpacity = useRef(new Animated.Value(0)).current;
  const introTranslateY = useRef(new Animated.Value(18)).current;
  const sliderOpacity = useRef(new Animated.Value(0)).current;
  const sliderTranslateY = useRef(new Animated.Value(20)).current;

  const logoWidth = Math.min(Math.max(width * 0.54, 184), 230);
  const logoHeight = logoWidth / 1.5;

  useEffect(() => {
    const animation = Animated.parallel([
      Animated.timing(introOpacity, {
        toValue: 1,
        duration: 650,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.timing(introTranslateY, {
        toValue: 0,
        duration: 650,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: USE_NATIVE_DRIVER,
      }),
      Animated.sequence([
        Animated.delay(180),
        Animated.parallel([
          Animated.timing(sliderOpacity, {
            toValue: 1,
            duration: 550,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
          Animated.timing(sliderTranslateY, {
            toValue: 0,
            duration: 550,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: USE_NATIVE_DRIVER,
          }),
        ]),
      ]),
    ]);

    animation.start();
    return () => animation.stop();
  }, [introOpacity, introTranslateY, sliderOpacity, sliderTranslateY]);

  const handleContinue = () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    router.replace('/login');
  };

  return (
    <Screen
      scroll
      className="bg-background"
      contentContainerStyle={{
        flexGrow: 1,
        paddingBottom: Math.max(insets.bottom, 16) + 16,
      }}
    >
      <StyledView className="relative flex-1 overflow-hidden px-6 pt-6">
        <StyledView
          pointerEvents="none"
          className="absolute -right-24 -top-20 h-64 w-64 rounded-full bg-accent/70"
        />
        <StyledView
          pointerEvents="none"
          className="absolute -left-24 bottom-28 h-52 w-52 rounded-full border border-primary/10"
        />

        <StyledView className="w-full max-w-[440px] flex-1 self-center">
          <Animated.View
            style={{
              opacity: introOpacity,
              transform: [{ translateY: introTranslateY }],
            }}
            className="flex-1 items-center justify-center py-8"
          >
            <StyledImage
              source={logo}
              resizeMode="contain"
              style={{ width: logoWidth, height: logoHeight }}
              accessibilityLabel="GATEGUARD logo"
            />

            <StyledText className="mt-6 text-center text-[30px] font-semibold leading-tight tracking-tight text-foreground">
              Welcome to <StyledText className="text-primary">GATEGUARD</StyledText>
            </StyledText>

            <StyledText className="mt-3 max-w-[320px] text-center text-[15px] leading-6 text-muted-foreground">
              Register your vehicles, manage gate access, and stay connected with your community—all
              in one secure app.
            </StyledText>

            <StyledView className="mt-5 flex-row items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5">
              <ShieldCheck size={14} color={colors.primary} strokeWidth={2.2} />
              <StyledText className="text-[12px] font-medium text-muted-foreground">
                Secure gate access
              </StyledText>
            </StyledView>
          </Animated.View>

          <Animated.View
            style={{
              opacity: sliderOpacity,
              transform: [{ translateY: sliderTranslateY }],
            }}
            className="w-full pb-2"
          >
            <SlideToContinue label="Slide to continue" onComplete={handleContinue} />
            <StyledText className="mt-3 text-center text-[12px] leading-4 text-muted-foreground">
              Drag the arrow all the way to the right to proceed to sign in.
            </StyledText>
          </Animated.View>
        </StyledView>
      </StyledView>
    </Screen>
  );
}
