import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  StyleSheet,
  useWindowDimensions,
} from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as Haptics from 'expo-haptics';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  RefreshCw,
  X,
  Zap,
  ZapOff,
} from 'lucide-react-native';
import { StyledPressable, StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { colors } from '@/src/theme/colors';
import * as vehiclesService from '@/src/services/vehicles';
import type {
  PlateRecognitionBox,
  PlateRecognitionResult,
} from '@/src/services/vehicles';

type ScannerPhase = 'scanning' | 'detected' | 'capturing' | 'success' | 'error';

type FrameSize = { width: number; height: number };

type OverlayBox = {
  box: PlateRecognitionBox;
  frame: FrameSize;
};

export type PlateCameraCapture = {
  photoUri: string;
  plateNumber: string;
  result: PlateRecognitionResult;
};

type PlateCameraScannerProps = {
  onClose: () => void;
  onCapture: (capture: PlateCameraCapture) => void;
};

const SCAN_QUALITY = 0.35;
const FINAL_QUALITY = 0.85;
const SCAN_INTERVAL_MS = 350;
const STABLE_FRAMES_REQUIRED = 2;
const MIN_OCR_CONFIDENCE = 0.7;
const MIN_DETECTION_CONFIDENCE = 0.35;
const MAX_CONSECUTIVE_MISSES = 6;
const SUCCESS_DISPLAY_MS = 750;

const STATUS_COPY: Record<ScannerPhase, { title: string; subtitle: string }> = {
  scanning: {
    title: 'Scanning for license plate...',
    subtitle: 'Position the license plate inside the frame and hold steady.',
  },
  detected: {
    title: 'License plate detected.',
    subtitle: 'Keep the plate steady while we confirm the reading.',
  },
  capturing: {
    title: 'Capturing photo...',
    subtitle: 'Taking a clear photo and verifying the recognized plate.',
  },
  success: {
    title: 'License plate successfully recognized.',
    subtitle: 'Adding the vehicle photo and plate number to the form.',
  },
  error: {
    title: 'Unable to recognize license plate. Please try again.',
    subtitle: 'Use a clear, well-lit view with the whole plate visible.',
  },
};

function boxOverlapRatio(a: PlateRecognitionBox, b: PlateRecognitionBox): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const intersection = Math.max(0, right - left) * Math.max(0, bottom - top);
  const minArea = Math.min(a.width * a.height, b.width * b.height);
  return minArea > 0 ? intersection / minArea : 0;
}

function isReliableRecognition(result: PlateRecognitionResult): boolean {
  if (!result.recognized) return false;
  const plate = vehiclesService.normalizeCompletePlate(result.plateNumber);
  if (!plate) return false;
  const ocr = result.confidence ?? 0;
  const detection = result.detectionConfidence ?? 1;
  return ocr >= MIN_OCR_CONFIDENCE && detection >= MIN_DETECTION_CONFIDENCE;
}

function plateDataUri(photo: { uri?: string | null; base64?: string | null }): string | null {
  if (photo.base64) return `data:image/jpeg;base64,${photo.base64}`;
  if (photo.uri) return photo.uri;
  return null;
}

function photoSourceUri(photo: { uri?: string | null; base64?: string | null }): string | null {
  if (Platform.OS !== 'web' && photo.uri) return photo.uri;
  return plateDataUri(photo);
}

export function PlateCameraScanner({ onClose, onCapture }: PlateCameraScannerProps) {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const cameraRef = useRef<CameraView | null>(null);
  const [permission, requestPermission] = useCameraPermissions();
  const requestedPermissionRef = useRef(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [phase, setPhase] = useState<ScannerPhase>('scanning');
  const [statusDetail, setStatusDetail] = useState<string | null>(null);
  const [recognizedPlate, setRecognizedPlate] = useState<string | null>(null);
  const [overlay, setOverlay] = useState<OverlayBox | null>(null);
  const [viewport, setViewport] = useState({ width: windowWidth, height: 0 });
  const [torch, setTorch] = useState(false);
  const [scanSession, setScanSession] = useState(0);

  const lockedRef = useRef(false);
  const stablePlateRef = useRef<string | null>(null);
  const stableCountRef = useRef(0);
  const stableBoxRef = useRef<PlateRecognitionBox | null>(null);
  const stableFrameRef = useRef<FrameSize | null>(null);
  const missesRef = useRef(0);
  const onCaptureRef = useRef(onCapture);
  const successTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    onCaptureRef.current = onCapture;
  }, [onCapture]);

  useEffect(() => {
    if (!permission || permission.granted || !permission.canAskAgain || requestedPermissionRef.current) {
      return;
    }
    requestedPermissionRef.current = true;
    void requestPermission();
  }, [permission, requestPermission]);

  useEffect(() => {
    return () => {
      if (successTimerRef.current) clearTimeout(successTimerRef.current);
    };
  }, []);

  const resetForRetry = useCallback(() => {
    lockedRef.current = false;
    stablePlateRef.current = null;
    stableCountRef.current = 0;
    stableBoxRef.current = null;
    stableFrameRef.current = null;
    missesRef.current = 0;
    setRecognizedPlate(null);
    setOverlay(null);
    setStatusDetail(null);
    setPhase('scanning');
    setScanSession((value) => value + 1);
  }, []);

  const performCapture = useCallback(
    async (stable: {
      plateNumber: string;
      result: PlateRecognitionResult;
      box: PlateRecognitionBox | null;
      frame: FrameSize | null;
    }) => {
      lockedRef.current = true;
      setPhase('capturing');
      setStatusDetail(null);
      try {
        const camera = cameraRef.current;
        if (!camera) throw new Error('Camera is not ready.');

        const photo = await camera.takePictureAsync({
          quality: FINAL_QUALITY,
          base64: true,
          skipProcessing: false,
          shutterSound: true,
        });
        const dataUri = plateDataUri(photo);
        if (!dataUri) throw new Error('Unable to capture the vehicle photo.');

        // One final recognition verifies the higher-resolution captured image. If the
        // final frame is somehow less readable, the multi-frame stable reading is already
        // verified and is used instead.
        let finalResult: PlateRecognitionResult | null = null;
        try {
          finalResult = await vehiclesService.recognizeVehiclePlate(dataUri);
        } catch {
          finalResult = null;
        }

        const finalPlate = finalResult?.recognized
          ? vehiclesService.normalizeCompletePlate(finalResult.plateNumber)
          : null;
        const plateNumber = finalPlate ?? stable.plateNumber;
        const result =
          finalResult?.recognized && finalPlate ? finalResult : stable.result;

        setRecognizedPlate(plateNumber);
        setOverlay(
          stable.box
            ? {
                box: stable.box,
                frame: stable.frame ?? { width: photo.width || 1, height: photo.height || 1 },
              }
            : null
        );
        setPhase('success');
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        successTimerRef.current = setTimeout(() => {
          onCaptureRef.current({
            photoUri: photoSourceUri(photo) || dataUri,
            plateNumber,
            result,
          });
        }, SUCCESS_DISPLAY_MS);
      } catch (error) {
        lockedRef.current = false;
        setPhase('error');
        setStatusDetail(
          error instanceof Error
            ? error.message
            : 'Unable to recognize license plate. Please try again.'
        );
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        setScanSession((value) => value + 1);
      }
    },
    []
  );

  const handleManualCapture = useCallback(async () => {
    if (lockedRef.current) return;
    lockedRef.current = true;
    setPhase('capturing');
    setStatusDetail(null);
    setOverlay(null);
    try {
      const camera = cameraRef.current;
      if (!camera) throw new Error('Camera is not ready.');
      const photo = await camera.takePictureAsync({
        quality: FINAL_QUALITY,
        base64: true,
        skipProcessing: false,
        shutterSound: true,
      });
      const dataUri = plateDataUri(photo);
      if (!dataUri) throw new Error('Unable to capture the vehicle photo.');
      const result = await vehiclesService.recognizeVehiclePlate(dataUri);
      const plateNumber = result.recognized
        ? vehiclesService.normalizeCompletePlate(result.plateNumber)
        : null;
      if (!plateNumber) {
        setPhase('error');
        setStatusDetail(
          result.message || 'No readable license plate was found in the captured photo.'
        );
        lockedRef.current = false;
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
        return;
      }
      setRecognizedPlate(plateNumber);
      setOverlay(
        result.box
          ? { box: result.box, frame: { width: photo.width || 1, height: photo.height || 1 } }
          : null
      );
      setPhase('success');
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      successTimerRef.current = setTimeout(() => {
        onCaptureRef.current({
          photoUri: photoSourceUri(photo) || dataUri,
          plateNumber,
          result,
        });
      }, SUCCESS_DISPLAY_MS);
    } catch (error) {
      lockedRef.current = false;
      setPhase('error');
      setStatusDetail(
        error instanceof Error
          ? error.message
          : 'Unable to recognize license plate. Please try again.'
      );
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
    }
  }, []);

  useEffect(() => {
    if (!permission?.granted || !cameraReady || cameraError) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const scheduleNext = () => {
      if (disposed || lockedRef.current) return;
      timer = setTimeout(() => void scanFrame(), SCAN_INTERVAL_MS);
    };

    const scanFrame = async () => {
      if (disposed || lockedRef.current) return;
      const camera = cameraRef.current;
      if (!camera) {
        scheduleNext();
        return;
      }

      try {
        const photo = await camera.takePictureAsync({
          quality: SCAN_QUALITY,
          base64: true,
          skipProcessing: false,
          shutterSound: false,
        });
        if (disposed) return;
        const frameUri = plateDataUri(photo);
        if (!frameUri) {
          scheduleNext();
          return;
        }

        const result = await vehiclesService.recognizeVehiclePlate(frameUri, { scanMode: true });
        if (disposed || lockedRef.current) return;

        const frame: FrameSize = {
          width: photo.width || 1,
          height: photo.height || 1,
        };
        if (result.box) setOverlay({ box: result.box, frame });
        else setOverlay(null);

        const plate = result.recognized
          ? vehiclesService.normalizeCompletePlate(result.plateNumber)
          : null;
        if (plate && isReliableRecognition(result)) {
          missesRef.current = 0;
          setRecognizedPlate(plate);
          setStatusDetail(null);
          const previousPlate = stablePlateRef.current;
          const previousBox = stableBoxRef.current;
          const samePlate = previousPlate === plate;
          const boxStable =
            !previousBox ||
            !result.box ||
            boxOverlapRatio(previousBox, result.box) >= 0.25;
          const count = samePlate && boxStable ? stableCountRef.current + 1 : 1;
          stablePlateRef.current = plate;
          stableBoxRef.current = result.box ?? previousBox ?? null;
          stableFrameRef.current = frame;
          stableCountRef.current = count;

          if (count >= STABLE_FRAMES_REQUIRED) {
            setPhase('detected');
            void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
            await performCapture({
              plateNumber: plate,
              result,
              box: stableBoxRef.current,
              frame: stableFrameRef.current,
            });
            return;
          }

          setPhase('detected');
          scheduleNext();
          return;
        }

        // A partially read or low-confidence result should not auto-capture.
        if (result.recognized && result.plateNumber && !plate) {
          setStatusDetail('Reading the complete plate number. Keep the plate steady.');
        } else if (result.status === 'Plate Detected') {
          setStatusDetail('Plate detected. Hold closer and keep it steady.');
        } else {
          setStatusDetail(null);
        }
        setRecognizedPlate(null);
        stablePlateRef.current = null;
        stableCountRef.current = 0;
        stableBoxRef.current = null;
        stableFrameRef.current = null;
        setPhase('scanning');

        missesRef.current += 1;
        if (missesRef.current >= MAX_CONSECUTIVE_MISSES) {
          setPhase('error');
          setOverlay(null);
          setRecognizedPlate(null);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          return;
        }
        scheduleNext();
      } catch (error) {
        if (disposed || lockedRef.current) return;
        missesRef.current += 1;
        setStatusDetail(
          error instanceof Error
            ? error.message
            : 'Unable to scan the plate. Keep the camera steady.'
        );
        if (missesRef.current >= MAX_CONSECUTIVE_MISSES) {
          setPhase('error');
          return;
        }
        setPhase('scanning');
        scheduleNext();
      }
    };

    scheduleNext();
    return () => {
      disposed = true;
      if (timer) clearTimeout(timer);
    };
  }, [permission?.granted, cameraReady, cameraError, scanSession, performCapture]);

  const overlayStyle = useMemo(() => {
    if (!overlay || viewport.width <= 0 || viewport.height <= 0) return null;
    const { box, frame } = overlay;
    if (frame.width <= 0 || frame.height <= 0) return null;
    // CameraView defaults to cover (aspect-fill) scaling.
    const scale = Math.max(viewport.width / frame.width, viewport.height / frame.height);
    const renderedWidth = frame.width * scale;
    const renderedHeight = frame.height * scale;
    const offsetX = (viewport.width - renderedWidth) / 2;
    const offsetY = (viewport.height - renderedHeight) / 2;
    const padding = 8;
    const left = Math.max(0, offsetX + box.x * scale - padding);
    const top = Math.max(0, offsetY + box.y * scale - padding);
    const right = Math.min(viewport.width, offsetX + (box.x + box.width) * scale + padding);
    const bottom = Math.min(viewport.height, offsetY + (box.y + box.height) * scale + padding);
    return {
      left,
      top,
      width: Math.max(24, right - left),
      height: Math.max(20, bottom - top),
    };
  }, [overlay, viewport]);

  const statusCopy = STATUS_COPY[phase];
  const isDetected = phase === 'detected' || phase === 'success';
  const isBusy = phase === 'capturing';
  const isError = phase === 'error';
  const statusColor = isDetected ? '#34D399' : isError ? '#F87171' : '#38BDF8';

  const renderPermissionGate = () => {
    if (!permission) {
      return (
        <StyledView className="flex-1 items-center justify-center gap-3 px-8">
          <ActivityIndicator color={colors.white} />
          <StyledText className="text-center text-base text-white">
            Preparing camera...
          </StyledText>
        </StyledView>
      );
    }
    if (!permission.granted) {
      return (
        <StyledView className="flex-1 items-center justify-center gap-4 px-8">
          <StyledView className="h-16 w-16 items-center justify-center rounded-full bg-white/10">
            <Camera size={28} color={colors.white} />
          </StyledView>
          <StyledText className="text-center text-lg font-semibold text-white">
            Camera access needed
          </StyledText>
          <StyledText className="text-center text-sm leading-5 text-white/70">
            Allow GATEGUARD to use your camera to scan and automatically capture license plates.
          </StyledText>
          {permission.canAskAgain ? (
            <Button className="mt-2 px-6" onPress={() => void requestPermission()}>
              Allow Camera
            </Button>
          ) : (
            <StyledText className="text-center text-sm leading-5 text-white/70">
              Enable camera access in your device settings, then try again.
            </StyledText>
          )}
          <Button variant="outline" className="mt-1 border-white/30 bg-transparent px-6" onPress={onClose}>
            <StyledText className="font-medium text-white">Go Back</StyledText>
          </Button>
        </StyledView>
      );
    }
    return null;
  };

  return (
    <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose}>
      <StyledView className="flex-1 bg-[#061224]">
        <StyledView
          className="flex-row items-center justify-between px-4 pb-3"
          style={{ paddingTop: insets.top + 8 }}
        >
          <StyledView className="flex-1">
            <StyledText className="text-[11px] font-semibold uppercase tracking-[2px] text-sky-300">
              GATEGUARD AI
            </StyledText>
            <StyledText className="mt-0.5 text-lg font-semibold text-white">
              Scan License Plate
            </StyledText>
          </StyledView>
          <StyledPressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="Close camera"
            hitSlop={10}
            className="h-10 w-10 items-center justify-center rounded-full bg-white/10 active:bg-white/20"
          >
            <X size={21} color={colors.white} />
          </StyledPressable>
        </StyledView>

        {!permission?.granted ? (
          renderPermissionGate()
        ) : (
          <>
            <StyledView
              className="relative flex-1 overflow-hidden rounded-3xl border border-white/10 bg-black"
              style={{ marginHorizontal: 16 }}
              onLayout={(event) => {
                const { width, height } = event.nativeEvent.layout;
                setViewport((previous) =>
                  previous.width === width && previous.height === height
                    ? previous
                    : { width, height }
                );
              }}
            >
              {cameraError ? (
                <StyledView className="flex-1 items-center justify-center gap-3 px-8">
                  <AlertCircle size={30} color="#F87171" />
                  <StyledText className="text-center text-base font-semibold text-white">
                    Camera unavailable
                  </StyledText>
                  <StyledText className="text-center text-sm leading-5 text-white/70">
                    {cameraError}
                  </StyledText>
                </StyledView>
              ) : (
                <>
                  <CameraView
                    ref={cameraRef}
                    style={StyleSheet.absoluteFill}
                    facing="back"
                    mode="picture"
                    animateShutter={false}
                    enableTorch={torch}
                    onCameraReady={() => setCameraReady(true)}
                    onMountError={(event) => {
                      setCameraError(event.message || 'Unable to start the camera.');
                    }}
                  />

                  {!cameraReady ? (
                    <StyledView className="absolute inset-0 items-center justify-center bg-black/60">
                      <ActivityIndicator color={colors.white} />
                      <StyledText className="mt-3 text-sm text-white/80">
                        Starting camera...
                      </StyledText>
                    </StyledView>
                  ) : null}

                  {overlayStyle ? (
                    <StyledView
                      pointerEvents="none"
                      className="absolute rounded-xl"
                      style={{
                        left: overlayStyle.left,
                        top: overlayStyle.top,
                        width: overlayStyle.width,
                        height: overlayStyle.height,
                        borderWidth: 2.5,
                        borderColor: isDetected ? '#34D399' : '#38BDF8',
                        backgroundColor: isDetected ? 'rgba(52,211,153,0.12)' : 'rgba(56,189,248,0.08)',
                        shadowColor: isDetected ? '#34D399' : '#38BDF8',
                        shadowOpacity: 0.8,
                        shadowRadius: 8,
                        shadowOffset: { width: 0, height: 0 },
                        elevation: 6,
                      }}
                    />
                  ) : (
                    <StyledView
                      pointerEvents="none"
                      className="absolute inset-x-10 items-center justify-center rounded-2xl border border-white/25"
                      style={{ top: '31%', height: '20%' }}
                    >
                      <StyledView className="rounded-full bg-black/45 px-3 py-1.5">
                        <StyledText className="text-[12px] font-medium text-white/85">
                          Align the license plate here
                        </StyledText>
                      </StyledView>
                    </StyledView>
                  )}

                  {recognizedPlate ? (
                    <StyledView
                      pointerEvents="none"
                      className="absolute left-4 right-4 items-center"
                      style={{ bottom: 18 }}
                    >
                      <StyledView
                        className="flex-row items-center gap-2 rounded-xl border px-4 py-2.5"
                        style={{
                          borderColor: isDetected ? 'rgba(52,211,153,0.55)' : 'rgba(56,189,248,0.5)',
                          backgroundColor: 'rgba(6,18,36,0.86)',
                        }}
                      >
                        <StyledText className="text-[10px] font-semibold uppercase tracking-[1.6px] text-white/60">
                          Plate
                        </StyledText>
                        <StyledText className="text-xl font-bold tracking-[2px] text-white">
                          {recognizedPlate}
                        </StyledText>
                      </StyledView>
                    </StyledView>
                  ) : null}

                  <StyledPressable
                    onPress={() => setTorch((value) => !value)}
                    accessibilityRole="button"
                    accessibilityLabel={torch ? 'Turn flashlight off' : 'Turn flashlight on'}
                    hitSlop={8}
                    className="absolute right-4 top-4 h-10 w-10 items-center justify-center rounded-full bg-black/45"
                  >
                    {torch ? (
                      <Zap size={18} color="#FDE68A" />
                    ) : (
                      <ZapOff size={18} color={colors.white} />
                    )}
                  </StyledPressable>
                </>
              )}
            </StyledView>

            <StyledView
              className="px-4"
              style={{ paddingTop: 14, paddingBottom: Math.max(insets.bottom, 14) + 4 }}
            >
              <StyledView
                className="rounded-2xl border border-white/10 bg-white/[0.07] px-4 py-3.5"
                accessibilityLiveRegion="polite"
              >
                <StyledView className="flex-row items-start gap-3">
                  <StyledView className="mt-0.5">
                    {isBusy ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : isDetected ? (
                      <CheckCircle2 size={20} color="#34D399" />
                    ) : isError ? (
                      <AlertCircle size={20} color="#F87171" />
                    ) : (
                      <RefreshCw size={19} color={statusColor} />
                    )}
                  </StyledView>
                  <StyledView className="flex-1">
                    <StyledText className="text-[15px] font-semibold text-white">
                      {statusCopy.title}
                    </StyledText>
                    <StyledText className="mt-1 text-[13px] leading-5 text-white/65">
                      {statusDetail || statusCopy.subtitle}
                    </StyledText>

                    {phase === 'detected' && stableCountRef.current > 0 ? (
                      <StyledView className="mt-2 flex-row items-center gap-1.5">
                        {Array.from({ length: STABLE_FRAMES_REQUIRED }).map((_, index) => (
                          <StyledView
                            key={index}
                            className="h-1.5 rounded-full"
                            style={{
                              width: index < stableCountRef.current ? 28 : 12,
                              backgroundColor:
                                index < stableCountRef.current ? '#34D399' : 'rgba(255,255,255,0.25)',
                            }}
                          />
                        ))}
                        <StyledText className="ml-1 text-[11px] font-medium text-emerald-300">
                          Hold steady
                        </StyledText>
                      </StyledView>
                    ) : null}
                  </StyledView>
                </StyledView>
              </StyledView>

              <StyledView className="mt-3 flex-row gap-3">
                <Button
                  variant="outline"
                  className="flex-1 border-white/20 bg-white/5"
                  onPress={onClose}
                  disabled={isBusy}
                >
                  <StyledText className="font-medium text-white">Cancel</StyledText>
                </Button>
                {isError ? (
                  <Button className="flex-1" onPress={resetForRetry}>
                    <RefreshCw size={17} color={colors.white} />
                    <StyledText className="ml-2 font-medium text-primary-foreground">
                      Try Again
                    </StyledText>
                  </Button>
                ) : (
                  <Button
                    className="flex-1"
                    onPress={() => void handleManualCapture()}
                    loading={isBusy}
                    disabled={isBusy || phase === 'success' || !cameraReady || Boolean(cameraError)}
                  >
                    <Camera size={17} color={colors.white} />
                    <StyledText className="ml-2 font-medium text-primary-foreground">
                      {isBusy ? 'Capturing...' : 'Capture Now'}
                    </StyledText>
                  </Button>
                )}
              </StyledView>
            </StyledView>
          </>
        )}
      </StyledView>
    </Modal>
  );
}
