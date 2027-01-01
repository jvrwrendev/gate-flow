import { useMemo } from 'react';
import { Image, Modal } from 'react-native';
import { Controller, useWatch, type UseFormReturn } from 'react-hook-form';
import { AlertCircle, CheckCircle2, X } from 'lucide-react-native';
import { StyledPressable, StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { Skeleton } from '@/src/components/ui/skeleton';
import { SearchableSelect, type SearchableSelectOption } from '@/src/components/ui/searchable-select';
import { FormField } from '@/src/components/layout/form-field';
import { ImageUploadField } from '@/src/components/shared/image-upload-field';
import { PlateCameraScanner } from '@/src/components/shared/plate-camera-scanner';
import type { VehiclePlateScanController } from '@/src/hooks/useVehiclePlateScan';
import {
  getVehicleModels,
  REGISTRATION_VEHICLE_TYPES,
  VEHICLE_BRANDS,
  VEHICLE_COLORS,
} from '@/src/data/vehicleCatalog';
import type { RegisterVehicleSchema } from '@/src/lib/schemas';
import { colors } from '@/src/theme/colors';

const BRAND_OPTIONS: SearchableSelectOption[] = VEHICLE_BRANDS.map((brand) => ({
  label: brand.name,
  value: brand.name,
}));

const COLOR_OPTIONS: SearchableSelectOption[] = VEHICLE_COLORS.map((color) => ({
  label: color.label,
  value: color.value,
  swatch: color.swatch,
}));

const DEFAULT_TYPE_OPTIONS: SearchableSelectOption[] = REGISTRATION_VEHICLE_TYPES.map((type) => ({
  label: type,
  value: type,
}));

interface VehicleFormFieldsProps {
  form: UseFormReturn<RegisterVehicleSchema>;
  scan: VehiclePlateScanController;
  typeOptions?: readonly SearchableSelectOption[];
}

export function VehicleFormFields({
  form,
  scan,
  typeOptions = DEFAULT_TYPE_OPTIONS,
}: VehicleFormFieldsProps) {
  const {
    control,
    setValue,
    getValues,
    clearErrors,
    formState: { errors },
  } = form;

  const watchedValues = useWatch({ control }) as Partial<RegisterVehicleSchema>;
  const selectedBrand = watchedValues.brand ?? '';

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

  const detectedPlate =
    scan.scanState?.status === 'success'
      ? watchedValues.plateNumber || scan.scanState.result.plateNumber || ''
      : '';
  const detectedPreviewUri =
    scan.scanState?.status === 'success'
      ? scan.scanState.result.cropImage || watchedValues.photoUrl || null
      : null;

  return (
    <>
      <StyledView className="gap-4">
        <FormField label="Vehicle image" error={errors.photoUrl?.message}>
          <Controller
            control={control}
            name="photoUrl"
            render={({ field: { onChange, value } }) => (
              <>
                <ImageUploadField
                  value={value || undefined}
                  onTakePhoto={() => scan.setScannerOpen(true)}
                  onChange={(uri) => {
                    onChange(uri ?? '');
                    scan.handlePhotoChange(uri);
                  }}
                />

                {scan.scanState?.status === 'scanning' ? (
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
                ) : scan.scanState?.status === 'error' ? (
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
                        {scan.scanState.message}
                      </StyledText>
                      <StyledPressable
                        onPress={() => scan.setScannerOpen(true)}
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
                  scan.markPlateManuallyEdited();
                  onChange(text);
                }}
                onBlur={onBlur}
                placeholder="ABC-1234"
                autoCapitalize="characters"
                invalid={!!errors.plateNumber}
                editable={!scan.isScanning}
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
                options={typeOptions}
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

      {scan.scannerOpen ? (
        <PlateCameraScanner
          onClose={() => scan.setScannerOpen(false)}
          onCapture={scan.handleScannerCapture}
        />
      ) : null}

      {scan.detectedPlateOpen && scan.scanState?.status === 'success' ? (
        <Modal
          visible
          transparent
          animationType="fade"
          onRequestClose={() => scan.setDetectedPlateOpen(false)}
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
                  onPress={() => scan.setDetectedPlateOpen(false)}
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

              <Button className="mt-5 w-full" onPress={() => scan.setDetectedPlateOpen(false)}>
                <X size={17} color={colors.primaryForeground} />
                <StyledText className="ml-2 font-medium text-primary-foreground">Close</StyledText>
              </Button>
            </StyledView>
          </StyledView>
        </Modal>
      ) : null}
    </>
  );
}
