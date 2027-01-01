import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, Modal, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, CheckCircle2, X } from 'lucide-react-native';
import { StyledPressable, StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { SearchableSelect, type SearchableSelectOption } from '@/src/components/ui/searchable-select';
import { FormField } from '@/src/components/layout/form-field';
import { Screen } from '@/src/components/layout/screen';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import { ImageUploadField } from '@/src/components/shared/image-upload-field';
import {
  PlateCameraScanner,
  type PlateCameraCapture,
} from '@/src/components/shared/plate-camera-scanner';
import { registerVehicleSchema, type RegisterVehicleSchema } from '@/src/lib/schemas';
import {
  getVehicleModels,
  REGISTRATION_VEHICLE_TYPES,
  VEHICLE_BRANDS,
  VEHICLE_COLORS,
} from '@/src/data/vehicleCatalog';
import * as vehiclesService from '@/src/services/vehicles';
import type { PlateRecognitionResult } from '@/src/services/vehicles';
import { colors } from '@/src/theme/colors';

type PlateScanState =
  | { status: 'scanning' }
  | { status: 'success'; result: PlateRecognitionResult }
  | { status: 'error'; message: string }
  | null;

const EMPTY_FORM = {
  plateNumber: '',
  brand: '',
  model: '',
  color: '',
  photoUrl: '',
};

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

export default function NewVehicleScreen() {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [detectedPlateOpen, setDetectedPlateOpen] = useState(false);
  const [scanState, setScanState] = useState<PlateScanState>(null);
  const scanRequestRef = useRef(0);
  const autoFilledPlateRef = useRef<string | null>(null);
  const detectedPopupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
    reset,
    setValue,
    getValues,
    clearErrors,
    formState: { errors },
  } = useForm<RegisterVehicleSchema>({
    resolver: zodResolver(registerVehicleSchema),
    defaultValues: EMPTY_FORM,
  });

  const watchedValues = useWatch({ control }) as Partial<RegisterVehicleSchema>;
  const selectedBrand = watchedValues.brand ?? '';

  const hasUnsavedChanges = useMemo(
    () =>
      Boolean(
        (watchedValues.plateNumber ?? '').trim() ||
          watchedValues.type ||
          watchedValues.brand ||
          watchedValues.model ||
          watchedValues.color ||
          watchedValues.photoUrl
      ),
    [watchedValues]
  );

  const brandModels = useMemo(() => getVehicleModels(selectedBrand), [selectedBrand]);
  const modelOptions = useMemo(
    () => brandModels.map((model) => ({ label: model, value: model })),
    [brandModels]
  );
  const hasBrand = selectedBrand.length > 0;
  const requiresManualModel = hasBrand && brandModels.length === 0;

  const handleBrandChange = (brand: string) => {
    if (brand === getValues('brand')) return;
    setValue('brand', brand, { shouldDirty: true, shouldValidate: true });
    setValue('model', '', { shouldDirty: true });
    clearErrors('model');
  };

  const openReview = () => {
    if (scanState?.status === 'scanning') return;
    void handleSubmit((values) => {
      router.push({
        pathname: '/vehicles/new/review',
        params: {
          plateNumber: values.plateNumber,
          type: values.type,
          brand: values.brand,
          model: values.model,
          color: values.color,
          photoUrl: values.photoUrl ?? '',
        },
      });
    })();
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
      const currentPlate = getValues('plateNumber');
      if (autoFilledPlateRef.current && currentPlate === autoFilledPlateRef.current) {
        setValue('plateNumber', '', { shouldDirty: true });
      }
      autoFilledPlateRef.current = null;
      return;
    }

    // A new photo starts a fresh scan, so clear any value tied to the previous photo.
    setValue('plateNumber', '', { shouldDirty: true });
    clearErrors('plateNumber');
    autoFilledPlateRef.current = null;
    setScanState({ status: 'scanning' });

    void (async () => {
      try {
        const result = await vehiclesService.recognizeVehiclePlate(uri);
        if (requestId !== scanRequestRef.current) return;

        if (result.recognized && result.plateNumber) {
          setValue('plateNumber', result.plateNumber, { shouldDirty: true });
          clearErrors('plateNumber');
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
    setValue('photoUrl', photoUri, { shouldDirty: true });
    setValue('plateNumber', plateNumber, { shouldDirty: true });
    clearErrors('photoUrl');
    clearErrors('plateNumber');
    autoFilledPlateRef.current = plateNumber;
    setScanState({ status: 'success', result });
    setScannerOpen(false);
    // Let the full-screen camera modal dismiss before presenting the result popup.
    detectedPopupTimerRef.current = setTimeout(() => {
      detectedPopupTimerRef.current = null;
      setDetectedPlateOpen(true);
    }, 350);
  };

  const handleDiscardPress = () => {
    if (!hasUnsavedChanges) {
      reset(EMPTY_FORM);
      clearPlateScan();
      return;
    }
    setDiscardOpen(true);
  };

  const confirmDiscard = () => {
    reset(EMPTY_FORM);
    clearPlateScan();
    setDiscardOpen(false);
  };

  const isScanning = scanState?.status === 'scanning';
  const detectedPlate =
    scanState?.status === 'success'
      ? watchedValues.plateNumber || scanState.result.plateNumber || ''
      : '';
  const detectedPreviewUri =
    scanState?.status === 'success'
      ? scanState.result.cropImage || watchedValues.photoUrl || null
      : null;

  return (
    <Screen
      scroll
      avoidKeyboard
      keyboardShouldPersistTaps="handled"
      footer={
        <BottomActionBar>
          <StyledView className="flex-row gap-3">
            <Button
              variant="outline"
              className="px-4"
              style={{ flex: 1 }}
              onPress={handleDiscardPress}
            >
              Discard
            </Button>
            <Button
              className="px-4"
              style={{ flex: 1.4 }}
              onPress={openReview}
              disabled={isScanning}
            >
              {isScanning ? 'Scanning Plate…' : 'Register Vehicle'}
            </Button>
          </StyledView>
        </BottomActionBar>
      }
    >
      <StyledView className="px-5 pt-4">
        <ScreenHeader
          title="Register Vehicle"
          subtitle="Add a vehicle for gate access approval"
          showBack
          className="mb-6"
        />

        <StyledView className="gap-4">
          <FormField label="Vehicle image" error={errors.photoUrl?.message}>
            <Controller
              control={control}
              name="photoUrl"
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
                      <ActivityIndicator size="small" color={colors.primary} />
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

          <FormField label="Plate number" error={errors.plateNumber?.message}>
            <Controller
              control={control}
              name="plateNumber"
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
                  invalid={!!errors.plateNumber}
                  editable={!isScanning}
                />
              )}
            />
          </FormField>

          <FormField label="Vehicle type" error={errors.type?.message}>
            <Controller
              control={control}
              name="type"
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
                  invalid={!!errors.type}
                />
              )}
            />
          </FormField>

          <FormField label="Brand" error={errors.brand?.message}>
            <Controller
              control={control}
              name="brand"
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
                  invalid={!!errors.brand}
                />
              )}
            />
          </FormField>

          <FormField label="Model" error={errors.model?.message}>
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
                name="model"
                render={({ field: { onChange, onBlur, value } }) => (
                  <>
                    <Input
                      value={value ?? ''}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      placeholder="Enter model name"
                      autoCapitalize="words"
                      invalid={!!errors.model}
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
                name="model"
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
                    invalid={!!errors.model}
                  />
                )}
              />
            )}
          </FormField>

          <FormField label="Color" error={errors.color?.message}>
            <Controller
              control={control}
              name="color"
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
                  invalid={!!errors.color}
                />
              )}
            />
          </FormField>

        </StyledView>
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
              Your vehicle details have not been registered yet. This will clear all entered
              information.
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
