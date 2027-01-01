import { useEffect, useMemo, useRef, useState } from 'react';
import { Image, Modal, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { format, addHours } from 'date-fns';
import { AlertCircle, CheckCircle2, X } from 'lucide-react-native';
import { StyledPressable, StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Skeleton } from '@/src/components/ui/skeleton';
import { SearchableSelect, type SearchableSelectOption } from '@/src/components/ui/searchable-select';
import { DateTimeField } from '@/src/components/ui/date-time-field';
import { FormField } from '@/src/components/layout/form-field';
import { Screen } from '@/src/components/layout/screen';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import { ImageUploadField } from '@/src/components/shared/image-upload-field';
import {
  PlateCameraScanner,
  type PlateCameraCapture,
} from '@/src/components/shared/plate-camera-scanner';
import { useAuth } from '@/src/context/AuthContext';
import { visitorPassSchema, type VisitorPassSchema } from '@/src/lib/schemas';
import {
  getVehicleModels,
  REGISTRATION_VEHICLE_TYPES,
  VEHICLE_BRANDS,
  VEHICLE_COLORS,
} from '@/src/data/vehicleCatalog';
import * as vehiclesService from '@/src/services/vehicles';
import type { PlateRecognitionResult } from '@/src/services/vehicles';
import * as visitorsService from '@/src/services/visitors';
import { colors } from '@/src/theme/colors';

type PlateScanState =
  | { status: 'scanning' }
  | { status: 'success'; result: PlateRecognitionResult }
  | { status: 'error'; message: string }
  | null;

const TYPE_OPTIONS: SearchableSelectOption[] = REGISTRATION_VEHICLE_TYPES.map((type) => ({
  label: type,
  value: type,
}));

const BRAND_OPTIONS: SearchableSelectOption[] = VEHICLE_BRANDS.map((brand) => ({
  label: brand.name,
  value: brand.name,
}));

const COLOR_OPTIONS: SearchableSelectOption[] = VEHICLE_COLORS.map((color) => ({
  label: color.label,
  value: color.value,
  swatch: color.swatch,
}));

const PURPOSE_OPTIONS: SearchableSelectOption[] = [
  { label: 'Entry', value: 'Entry' },
  { label: 'Delivery', value: 'Delivery' },
  { label: 'Maintenance', value: 'Maintenance' },
  { label: 'Visit', value: 'Visit' },
  { label: 'Pickup', value: 'Pickup' },
  { label: 'Other', value: 'Other' },
];

const STEPS = [
  { id: 1, title: 'Visitor' },
  { id: 2, title: 'Vehicle' },
  { id: 3, title: 'Schedule' },
  { id: 4, title: 'Review' },
] as const;

type StepId = 1 | 2 | 3 | 4;

function toLocalInputValue(date: Date) {
  return format(date, "yyyy-MM-dd'T'HH:mm");
}

function formatSchedule(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return format(date, 'MMM d, yyyy • h:mm a');
}

function normalizePhMobileInput(text: string): string {
  let digits = text.replace(/\D/g, '');
  if (digits.startsWith('63')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export default function NewVisitorPassScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [step, setStep] = useState<StepId>(1);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [detectedPlateOpen, setDetectedPlateOpen] = useState(false);
  const [scanState, setScanState] = useState<PlateScanState>(null);
  const scanRequestRef = useRef(0);
  const autoFilledPlateRef = useRef<string | null>(null);
  const detectedPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [defaultSchedule] = useState(() => {
    const now = new Date();
    return {
      start: toLocalInputValue(addHours(now, 2)),
      end: toLocalInputValue(addHours(now, 6)),
    };
  });

  const emptyForm = useMemo(
    () => ({
      visitorName: '',
      visitorPhone: '',
      purpose: '',
      vehiclePhotoUrl: '',
      vehiclePlate: '',
      vehicleType: undefined as VisitorPassSchema['vehicleType'] | undefined,
      vehicleBrand: '',
      vehicleModel: '',
      vehicleColor: '',
      scheduledStart: defaultSchedule.start,
      scheduledEnd: defaultSchedule.end,
      notes: '',
    }),
    [defaultSchedule]
  );

  const clearDetectedPopupTimer = () => {
    if (detectedPopupTimerRef.current) {
      clearTimeout(detectedPopupTimerRef.current);
      detectedPopupTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      scanRequestRef.current += 1;
      if (detectedPopupTimerRef.current) {
        clearTimeout(detectedPopupTimerRef.current);
      }
    };
  }, []);

  const {
    control,
    handleSubmit,
    trigger,
    reset,
    setValue,
    getValues,
    clearErrors,
    formState: { errors, isSubmitting },
  } = useForm<VisitorPassSchema>({
    resolver: zodResolver(visitorPassSchema),
    defaultValues: emptyForm,
  });

  const watchedValues = useWatch({ control }) as Partial<VisitorPassSchema>;
  const selectedBrand = watchedValues.vehicleBrand ?? '';

  const hasUnsavedChanges = useMemo(
    () =>
      Boolean(
        (watchedValues.visitorName ?? '').trim() ||
          (watchedValues.visitorPhone ?? '').trim() ||
          (watchedValues.purpose ?? '').trim() ||
          (watchedValues.vehiclePhotoUrl ?? '').trim() ||
          (watchedValues.vehiclePlate ?? '').trim() ||
          watchedValues.vehicleType ||
          watchedValues.vehicleBrand ||
          watchedValues.vehicleModel ||
          watchedValues.vehicleColor ||
          (watchedValues.notes ?? '').trim() ||
          (watchedValues.scheduledStart && watchedValues.scheduledStart !== defaultSchedule.start) ||
          (watchedValues.scheduledEnd && watchedValues.scheduledEnd !== defaultSchedule.end)
      ),
    [watchedValues, defaultSchedule]
  );

  const brandModels = useMemo(() => getVehicleModels(selectedBrand), [selectedBrand]);
  const modelOptions = useMemo(
    () => brandModels.map((model) => ({ label: model, value: model })),
    [brandModels]
  );
  const hasBrand = selectedBrand.length > 0;
  const requiresManualModel = hasBrand && brandModels.length === 0;

  const handleBrandChange = (brand: string) => {
    if (brand === getValues('vehicleBrand')) return;
    setValue('vehicleBrand', brand, { shouldDirty: true, shouldValidate: true });
    setValue('vehicleModel', '', { shouldDirty: true });
    clearErrors('vehicleModel');
  };

  const clearPlateScan = () => {
    scanRequestRef.current += 1;
    clearDetectedPopupTimer();
    autoFilledPlateRef.current = null;
    setDetectedPlateOpen(false);
    setScanState(null);
  };

  const handlePhotoChange = (uri: string | undefined) => {
    const requestId = ++scanRequestRef.current;
    clearDetectedPopupTimer();
    setDetectedPlateOpen(false);

    if (!uri) {
      setScanState(null);
      const currentPlate = getValues('vehiclePlate');
      if (autoFilledPlateRef.current && currentPlate === autoFilledPlateRef.current) {
        setValue('vehiclePlate', '', { shouldDirty: true });
      }
      autoFilledPlateRef.current = null;
      return;
    }

    // A new photo starts a fresh scan, so clear any value tied to the previous photo.
    setValue('vehiclePlate', '', { shouldDirty: true });
    clearErrors('vehiclePlate');
    autoFilledPlateRef.current = null;
    setScanState({ status: 'scanning' });

    void (async () => {
      try {
        const result = await vehiclesService.recognizeVehiclePlate(uri);
        if (requestId !== scanRequestRef.current) return;

        if (result.recognized && result.plateNumber) {
          setValue('vehiclePlate', result.plateNumber, { shouldDirty: true });
          clearErrors('vehiclePlate');
          autoFilledPlateRef.current = result.plateNumber;
          setScanState({ status: 'success', result });
          setDetectedPlateOpen(true);
        } else {
          setScanState({
            status: 'error',
            message:
              result.message ||
              'No readable plate number was found. Upload another photo and try again.',
          });
        }
      } catch (e) {
        if (requestId !== scanRequestRef.current) return;
        setScanState({
          status: 'error',
          message:
            e instanceof Error
              ? e.message
              : 'Unable to scan the plate number. Upload another photo and try again.',
        });
      }
    })();
  };

  const handleScannerCapture = ({ photoUri, plateNumber, result }: PlateCameraCapture) => {
    scanRequestRef.current += 1;
    clearDetectedPopupTimer();
    setValue('vehiclePhotoUrl', photoUri, { shouldDirty: true });
    setValue('vehiclePlate', plateNumber, { shouldDirty: true });
    clearErrors('vehiclePhotoUrl');
    clearErrors('vehiclePlate');
    autoFilledPlateRef.current = plateNumber;
    setScanState({ status: 'success', result });
    setScannerOpen(false);
    // Let the full-screen camera modal dismiss before presenting the result popup.
    detectedPopupTimerRef.current = setTimeout(() => {
      detectedPopupTimerRef.current = null;
      setDetectedPlateOpen(true);
    }, 350);
  };

  const onSubmit = async (data: VisitorPassSchema) => {
    setError(null);
    try {
      const visitorPhone = normalizePhMobileInput(data.visitorPhone ?? '');
      const pass = await visitorsService.createVisitorPass(user!.id, {
        ...data,
        visitorPhone: visitorPhone ? `+63${visitorPhone}` : undefined,
      });
      router.replace({
        pathname: '/visitor/[id]',
        params: { id: pass.id, saved: 'submitted' },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to request visitor pass');
    }
  };

  const goNext = async () => {
    setError(null);
    let valid = false;
    if (step === 1) {
      valid = await trigger(['visitorName', 'visitorPhone', 'purpose']);
    } else if (step === 2) {
      valid = await trigger([
        'vehiclePhotoUrl',
        'vehiclePlate',
        'vehicleType',
        'vehicleBrand',
        'vehicleModel',
        'vehicleColor',
      ]);
    } else {
      valid = await trigger();
    }
    if (!valid) return;
    if (step < 4) setStep((s) => (s + 1) as StepId);
  };

  const goPrevious = () => {
    if (step > 1) setStep((s) => (s - 1) as StepId);
  };

  const openConfirmation = async () => {
    setError(null);
    const valid = await trigger();
    if (!valid) return;
    setConfirmOpen(true);
  };

  const confirmSubmit = () => {
    setConfirmOpen(false);
    void handleSubmit(onSubmit)();
  };

  const handleDiscardPress = () => {
    if (!hasUnsavedChanges) {
      reset(emptyForm);
      clearPlateScan();
      setError(null);
      return;
    }
    setDiscardOpen(true);
  };

  const confirmDiscard = () => {
    reset(emptyForm);
    clearPlateScan();
    setError(null);
    setStep(1);
    setDiscardOpen(false);
  };

  const isScanning = scanState?.status === 'scanning';
  const detectedPlate =
    scanState?.status === 'success'
      ? watchedValues.vehiclePlate || scanState.result.plateNumber || ''
      : '';
  const detectedPreviewUri =
    scanState?.status === 'success'
      ? scanState.result.cropImage || watchedValues.vehiclePhotoUrl || null
      : null;

  return (
    <Screen
      scroll
      avoidKeyboard
      keyboardShouldPersistTaps="handled"
      footer={
        <BottomActionBar>
          <StyledView className="flex-row gap-3">
            {step === 1 ? (
              <Button
                variant="outline"
                className="px-4"
                style={{ flex: 1 }}
                onPress={handleDiscardPress}
                disabled={isSubmitting}
              >
                Discard
              </Button>
            ) : (
              <Button
                variant="outline"
                className="px-4"
                style={{ flex: 1 }}
                onPress={goPrevious}
                disabled={isSubmitting}
              >
                Back
              </Button>
            )}
            {step === 4 ? (
              <Button
                className="px-4"
                style={{ flex: 1.4 }}
                loading={isSubmitting}
                disabled={isScanning || isSubmitting}
                onPress={() => void openConfirmation()}
              >
                Request pass
              </Button>
            ) : (
              <Button
                className="px-4"
                style={{ flex: 1.4 }}
                onPress={() => void goNext()}
                disabled={isScanning}
              >
                {isScanning ? 'Scanning Plate…' : 'Continue'}
              </Button>
            )}
          </StyledView>
        </BottomActionBar>
      }
    >
      <StyledView className="px-5 pt-4">
        <ScreenHeader
          title="Request visitor pass"
          subtitle="Submit a visitor access request for approval"
          showBack
          onBack={() => {
            if (step > 1) goPrevious();
            else router.back();
          }}
          className="mb-5"
        />

        <StyledView className="mb-5">
          <StepIndicator current={step} />
        </StyledView>

        {step === 1 ? (
          <StyledView className="gap-4">
            <StepHeading
              title="Visitor details"
              subtitle="Tell us who is visiting and why they need access."
            />

            <FormField label="Visitor name" error={errors.visitorName?.message}>
              <ControlledInput
                control={control}
                name="visitorName"
                placeholder="Jane Smith"
              />
            </FormField>

            <FormField label="Visitor phone (optional)" error={errors.visitorPhone?.message}>
              <Controller
                control={control}
                name="visitorPhone"
                render={({ field: { onChange, onBlur, value } }) => (
                  <StyledView
                    className={`flex-row items-center rounded-xl border bg-background ${
                      errors.visitorPhone ? 'border-destructive' : 'border-input'
                    }`}
                  >
                    <StyledView className="h-14 flex-row items-center gap-2 border-r border-border px-4">
                      <StyledText className="text-[20px]">🇵🇭</StyledText>
                      <StyledText className="text-base font-medium text-foreground">+63</StyledText>
                    </StyledView>
                    <StyledView className="flex-1">
                      <Input
                        value={value ?? ''}
                        onChangeText={(text) => onChange(normalizePhMobileInput(text))}
                        onBlur={onBlur}
                        placeholder="912 345 6789"
                        keyboardType="phone-pad"
                        textContentType="telephoneNumber"
                        autoComplete="tel"
                        invalid={!!errors.visitorPhone}
                        className="border-0"
                        containerClassName="border-0"
                      />
                    </StyledView>
                  </StyledView>
                )}
              />
            </FormField>

            <FormField label="Purpose of visit" error={errors.purpose?.message}>
              <Controller
                control={control}
                name="purpose"
                render={({ field: { onChange, value } }) => (
                  <SearchableSelect
                    value={value}
                    options={PURPOSE_OPTIONS}
                    onChange={onChange}
                    placeholder="Select purpose of visit"
                    modalTitle="Purpose of visit"
                    modalSubtitle="Choose the reason for the visitor entry"
                    searchPlaceholder="Search purposes"
                    emptyTitle="Purpose not found"
                    emptyDescription="Try a different purpose."
                    invalid={!!errors.purpose}
                  />
                )}
              />
            </FormField>
          </StyledView>
        ) : null}

        {step === 2 ? (
          <StyledView className="gap-4">
            <StepHeading
              title="Vehicle details"
              subtitle="Add a clear vehicle photo and confirm its details."
            />

            <FormField label="Vehicle image" error={errors.vehiclePhotoUrl?.message}>
              <Controller
                control={control}
                name="vehiclePhotoUrl"
                render={({ field: { onChange, value } }) => (
                  <>
                    <ImageUploadField
                      value={value || undefined}
                      onTakePhoto={() => setScannerOpen(true)}
                      onChange={(uri) => {
                        onChange(uri ?? '');
                        handlePhotoChange(uri);
                      }}
                    />

                    {scanState?.status === 'scanning' ? (
                      <StyledView className="mt-2 flex-row items-center gap-3 rounded-xl border border-primary/20 bg-accent px-3.5 py-3">
                        <Skeleton className="h-5 w-5 rounded-full" />
                        <StyledView className="flex-1">
                          <StyledText className="text-sm font-semibold text-foreground">
                            Scanning plate number…
                          </StyledText>
                          <StyledText className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                            Detecting the plate and reading the characters from your photo.
                          </StyledText>
                        </StyledView>
                      </StyledView>
                    ) : scanState?.status === 'error' ? (
                      <StyledView
                        className="mt-2 flex-row items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 px-3.5 py-3"
                        accessibilityRole="alert"
                      >
                        <AlertCircle size={18} color={colors.destructive} style={{ marginTop: 1 }} />
                        <StyledView className="flex-1">
                          <StyledText className="text-sm font-semibold text-foreground">
                            Plate not recognized
                          </StyledText>
                          <StyledText className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                            {scanState.message}
                          </StyledText>
                          <StyledPressable
                            onPress={() => setScannerOpen(true)}
                            accessibilityRole="button"
                            className="mt-2 self-start"
                          >
                            <StyledText className="text-[13px] font-semibold text-primary">
                              Try camera again
                            </StyledText>
                          </StyledPressable>
                        </StyledView>
                      </StyledView>
                    ) : null}
                  </>
                )}
              />
            </FormField>

            <FormField label="Plate number" error={errors.vehiclePlate?.message}>
              <Controller
                control={control}
                name="vehiclePlate"
                render={({ field: { onChange, onBlur, value } }) => (
                  <Input
                    value={value ?? ''}
                    onChangeText={(text) => {
                      autoFilledPlateRef.current = null;
                      onChange(text);
                    }}
                    onBlur={onBlur}
                    placeholder="ABC-1234"
                    autoCapitalize="characters"
                    invalid={!!errors.vehiclePlate}
                    editable={!isScanning}
                  />
                )}
              />
            </FormField>

            <FormField label="Vehicle type" error={errors.vehicleType?.message}>
              <Controller
                control={control}
                name="vehicleType"
                render={({ field: { onChange, value } }) => (
                  <SearchableSelect
                    value={value}
                    options={TYPE_OPTIONS}
                    onChange={onChange}
                    placeholder="Select vehicle type"
                    modalTitle="Vehicle type"
                    modalSubtitle="Choose the type of vehicle"
                    searchPlaceholder="Search vehicle types"
                    emptyTitle="Vehicle type not found"
                    emptyDescription="Try a different vehicle type."
                    invalid={!!errors.vehicleType}
                  />
                )}
              />
            </FormField>

            <FormField label="Brand" error={errors.vehicleBrand?.message}>
              <Controller
                control={control}
                name="vehicleBrand"
                render={({ field: { value } }) => (
                  <SearchableSelect
                    value={value}
                    options={BRAND_OPTIONS}
                    onChange={handleBrandChange}
                    placeholder="Select brand"
                    modalTitle="Vehicle brand"
                    modalSubtitle="Choose from 58 brands"
                    searchPlaceholder="Search brands"
                    emptyTitle="Brand not found"
                    emptyDescription="Try a different brand name."
                    invalid={!!errors.vehicleBrand}
                  />
                )}
              />
            </FormField>

            <FormField label="Model" error={errors.vehicleModel?.message}>
              {!hasBrand ? (
                <SearchableSelect
                  value=""
                  options={[]}
                  onChange={() => {}}
                  placeholder="Select a brand first"
                  disabled
                />
              ) : requiresManualModel ? (
                <Controller
                  control={control}
                  name="vehicleModel"
                  render={({ field: { onChange, onBlur, value } }) => (
                    <>
                      <Input
                        value={value ?? ''}
                        onChangeText={onChange}
                        onBlur={onBlur}
                        placeholder="Enter model name"
                        autoCapitalize="words"
                        invalid={!!errors.vehicleModel}
                      />
                      <StyledText className="text-[13px] leading-5 text-muted-foreground">
                        No model list is available for {selectedBrand}. Enter the model manually.
                      </StyledText>
                    </>
                  )}
                />
              ) : (
                <Controller
                  control={control}
                  name="vehicleModel"
                  render={({ field: { onChange, value } }) => (
                    <SearchableSelect
                      value={value}
                      options={modelOptions}
                      onChange={onChange}
                      placeholder="Select model"
                      modalTitle={`${selectedBrand} models`}
                      modalSubtitle="Choose a model for the selected brand"
                      searchPlaceholder="Search models"
                      emptyTitle="Model not found"
                      emptyDescription={`No ${selectedBrand} model matches your search.`}
                      invalid={!!errors.vehicleModel}
                    />
                  )}
                />
              )}
            </FormField>

            <FormField label="Color" error={errors.vehicleColor?.message}>
              <Controller
                control={control}
                name="vehicleColor"
                render={({ field: { onChange, value } }) => (
                  <SearchableSelect
                    value={value}
                    options={COLOR_OPTIONS}
                    onChange={onChange}
                    placeholder="Select color"
                    modalTitle="Vehicle color"
                    modalSubtitle="Choose the vehicle color"
                    searchPlaceholder="Search colors"
                    emptyTitle="Color not found"
                    emptyDescription="Try a different color name."
                    invalid={!!errors.vehicleColor}
                  />
                )}
              />
            </FormField>
          </StyledView>
        ) : null}

        {step === 3 ? (
          <StyledView className="gap-4">
            <StepHeading
              title="Visit schedule"
              subtitle="Choose when the visitor is allowed to enter and exit."
            />

            <FormField label="Start date & time" error={errors.scheduledStart?.message}>
              <Controller
                control={control}
                name="scheduledStart"
                render={({ field: { onChange, value } }) => (
                  <DateTimeField
                    value={value}
                    onChange={onChange}
                    placeholder="Select start date and time"
                    modalTitle="Start date & time"
                    invalid={!!errors.scheduledStart}
                  />
                )}
              />
            </FormField>

            <FormField label="End date & time" error={errors.scheduledEnd?.message}>
              <Controller
                control={control}
                name="scheduledEnd"
                render={({ field: { onChange, value } }) => (
                  <DateTimeField
                    value={value}
                    onChange={onChange}
                    placeholder="Select end date and time"
                    modalTitle="End date & time"
                    invalid={!!errors.scheduledEnd}
                  />
                )}
              />
            </FormField>

            <FormField label="Notes (optional)" error={errors.notes?.message}>
              <ControlledInput
                control={control}
                name="notes"
                placeholder="Any special instructions"
              />
            </FormField>
          </StyledView>
        ) : null}

        {step === 4 ? <ReviewDetails values={watchedValues} /> : null}

        {error ? (
          <StyledText className="mt-4 text-center text-sm text-destructive">{error}</StyledText>
        ) : null}
      </StyledView>

      {scannerOpen ? (
        <PlateCameraScanner
          onClose={() => setScannerOpen(false)}
          onCapture={handleScannerCapture}
        />
      ) : null}

      {detectedPlateOpen && scanState?.status === 'success' ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => setDetectedPlateOpen(false)}
        >
          <StyledView className="flex-1 items-center justify-center bg-black/55 px-5">
            <StyledView
              className="w-full rounded-2xl border border-border bg-white p-5"
              style={{ maxWidth: 420 }}
            >
              <StyledView className="flex-row items-center justify-between">
                <StyledView className="flex-1 flex-row items-center gap-2.5 pr-3">
                  <CheckCircle2 size={22} color="#059669" style={{ flexShrink: 0 }} />
                  <StyledText className="text-lg font-semibold text-foreground">
                    Plate number detected
                  </StyledText>
                </StyledView>
                <StyledPressable
                  onPress={() => setDetectedPlateOpen(false)}
                  accessibilityRole="button"
                  accessibilityLabel="Exit and close plate details"
                  hitSlop={10}
                  className="h-9 w-9 items-center justify-center rounded-full bg-slate-100 active:bg-slate-200"
                >
                  <X size={19} color={colors.navy} />
                </StyledPressable>
              </StyledView>

              {detectedPreviewUri ? (
                <StyledView className="mt-4 overflow-hidden rounded-xl border border-border bg-slate-50">
                  <Image
                    source={{ uri: detectedPreviewUri }}
                    style={{ width: '100%', height: 150 }}
                    resizeMode="cover"
                  />
                </StyledView>
              ) : null}

              <StyledView className="mt-4 items-center rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-4">
                <StyledText className="text-[11px] font-semibold uppercase tracking-[1.8px] text-emerald-700">
                  Recognized plate number
                </StyledText>
                <StyledText className="mt-1.5 text-3xl font-bold tracking-[2.5px] text-navy">
                  {detectedPlate}
                </StyledText>
              </StyledView>

              <StyledText className="mt-4 text-center text-[13px] leading-5 text-muted-foreground">
                The photo and plate number were added to the form. You can edit the plate
                number before continuing.
              </StyledText>

              <Button className="mt-5 w-full" onPress={() => setDetectedPlateOpen(false)}>
                <X size={17} color={colors.primaryForeground} />
                <StyledText className="ml-2 font-medium text-primary-foreground">Close</StyledText>
              </Button>
            </StyledView>
          </StyledView>
        </Modal>
      ) : null}

      <Modal
        visible={confirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setConfirmOpen(false)}
      >
        <StyledView className="flex-1 items-center justify-center bg-black/40 px-5">
          <Pressable
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            onPress={() => setConfirmOpen(false)}
            accessibilityLabel="Close visitor pass confirmation"
          />
          <StyledView
            className="w-full max-w-[400px] rounded-2xl border border-border bg-background p-5"
            accessibilityRole="alert"
          >
            <StyledText className="text-xl font-semibold text-foreground">
              Confirm request?
            </StyledText>
            <StyledText className="mt-2 text-[15px] leading-6 text-muted-foreground">
              {watchedValues.visitorName?.trim()
                ? `Submit the visitor pass request for ${watchedValues.visitorName.trim()}?`
                : 'Submit this visitor pass request for approval?'}
            </StyledText>
            <StyledText className="mt-2 text-[13px] leading-5 text-muted-foreground">
              Please make sure the details above are correct before submitting.
            </StyledText>
            <StyledView className="mt-5 flex-row justify-between gap-3">
              <Button
                variant="outline"
                className="flex-1"
                onPress={() => setConfirmOpen(false)}
              >
                Cancel
              </Button>
              <Button className="flex-1" onPress={confirmSubmit}>
                Request pass
              </Button>
            </StyledView>
          </StyledView>
        </StyledView>
      </Modal>

      <Modal
        visible={discardOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setDiscardOpen(false)}
      >
        <StyledView className="flex-1 items-center justify-center bg-black/40 px-5">
          <Pressable
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            onPress={() => setDiscardOpen(false)}
            accessibilityLabel="Close discard confirmation"
          />
          <StyledView
            className="w-full max-w-[400px] rounded-2xl border border-border bg-background p-5"
            accessibilityRole="alert"
          >
            <StyledText className="text-xl font-semibold text-foreground">
              Discard changes?
            </StyledText>
            <StyledText className="mt-2 text-[15px] leading-6 text-muted-foreground">
              Your visitor pass details have not been submitted yet. This will clear all
              entered information.
            </StyledText>
            <StyledView className="mt-5 flex-row justify-between gap-3">
              <Button variant="destructive" className="flex-1" onPress={confirmDiscard}>
                Discard Changes
              </Button>
              <Button variant="outline" className="flex-1" onPress={() => setDiscardOpen(false)}>
                Cancel
              </Button>
            </StyledView>
          </StyledView>
        </StyledView>
      </Modal>
    </Screen>
  );
}

function StepIndicator({ current }: { current: StepId }) {
  return (
    <StyledView className="flex-row">
      {STEPS.map((s, index) => {
        const active = current === s.id;
        const done = current > s.id;
        return (
          <StyledView key={s.id} className="flex-1 items-center gap-1.5">
            <StyledView className="w-full flex-row items-center">
              <StyledView
                className={`h-[2px] flex-1 ${
                  index === 0 ? 'bg-transparent' : done || active ? 'bg-primary' : 'bg-border'
                }`}
              />
              <StyledView
                className={`h-8 w-8 items-center justify-center rounded-full border ${
                  active || done ? 'border-primary bg-primary' : 'border-border bg-background'
                }`}
              >
                <StyledText
                  className={`text-[13px] font-semibold ${
                    active || done ? 'text-primary-foreground' : 'text-muted-foreground'
                  }`}
                >
                  {s.id}
                </StyledText>
              </StyledView>
              <StyledView
                className={`h-[2px] flex-1 ${
                  index === STEPS.length - 1 ? 'bg-transparent' : done ? 'bg-primary' : 'bg-border'
                }`}
              />
            </StyledView>
            <StyledText
              className={`text-[11px] ${
                active ? 'font-semibold text-foreground' : 'text-muted-foreground'
              }`}
            >
              {s.title}
            </StyledText>
          </StyledView>
        );
      })}
    </StyledView>
  );
}

function StepHeading({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <StyledView className="gap-1">
      <StyledText className="text-lg font-semibold text-foreground">{title}</StyledText>
      <StyledText className="text-[15px] leading-6 text-muted-foreground">{subtitle}</StyledText>
    </StyledView>
  );
}

function ReviewDetails({ values }: { values: Partial<VisitorPassSchema> }) {
  const phone = normalizePhMobileInput(values.visitorPhone ?? '');

  return (
    <StyledView className="gap-4">
      <StepHeading
        title="Review details"
        subtitle="Check your visitor pass information before submitting."
      />

      {values.vehiclePhotoUrl ? (
        <StyledView className="overflow-hidden rounded-xl border border-border bg-slate-50">
          <Image
            source={{ uri: values.vehiclePhotoUrl }}
            style={{ width: '100%', height: 190 }}
            resizeMode="cover"
          />
        </StyledView>
      ) : null}

      <ReviewSection title="Visitor">
        <ReviewRow label="Visitor name" value={values.visitorName?.trim() || '—'} />
        <ReviewRow label="Phone number" value={phone ? `+63 ${phone}` : 'Not provided'} />
        <ReviewRow label="Purpose of visit" value={values.purpose || '—'} last />
      </ReviewSection>

      <ReviewSection title="Vehicle">
        <ReviewRow label="Plate number" value={values.vehiclePlate || '—'} />
        <ReviewRow label="Vehicle type" value={values.vehicleType || '—'} />
        <ReviewRow label="Brand" value={values.vehicleBrand || '—'} />
        <ReviewRow label="Model" value={values.vehicleModel || '—'} />
        <ReviewRow label="Color" value={values.vehicleColor || '—'} last />
      </ReviewSection>

      <ReviewSection title="Schedule">
        <ReviewRow label="Start" value={formatSchedule(values.scheduledStart)} />
        <ReviewRow label="End" value={formatSchedule(values.scheduledEnd)} />
        <ReviewRow label="Notes" value={values.notes?.trim() || 'None'} last />
      </ReviewSection>
    </StyledView>
  );
}

function ReviewSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <StyledView className="gap-2">
      <StyledText className="text-[12px] font-semibold uppercase tracking-[1px] text-muted-foreground">
        {title}
      </StyledText>
      <StyledView className="rounded-xl border border-border bg-background px-4">
        {children}
      </StyledView>
    </StyledView>
  );
}

function ReviewRow({
  label,
  value,
  last = false,
}: {
  label: string;
  value: string;
  last?: boolean;
}) {
  return (
    <StyledView
      className={`flex-row items-start justify-between gap-4 py-3 ${
        last ? '' : 'border-b border-border/60'
      }`}
    >
      <StyledText className="text-sm text-muted-foreground">{label}</StyledText>
      <StyledText className="flex-1 text-right text-[15px] font-medium text-foreground">
        {value}
      </StyledText>
    </StyledView>
  );
}

function ControlledInput({
  control,
  name,
  ...props
}: {
  control: ReturnType<typeof useForm<VisitorPassSchema>>['control'];
  name: keyof VisitorPassSchema;
} & React.ComponentPropsWithoutRef<typeof Input>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { onChange, onBlur, value } }) => (
        <Input onBlur={onBlur} onChangeText={onChange} value={value ?? ''} {...props} />
      )}
    />
  );
}
