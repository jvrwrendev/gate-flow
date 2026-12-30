import { useMemo, useState } from 'react';
import { Image, Modal, Pressable, ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StyledPressable, StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Input } from '@/src/components/ui/input';
import { SearchableSelect, type SearchableSelectOption } from '@/src/components/ui/searchable-select';
import { FormField } from '@/src/components/layout/form-field';
import { Screen } from '@/src/components/layout/screen';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import { ImageUploadField } from '@/src/components/shared/image-upload-field';
import { useAuth } from '@/src/context/AuthContext';
import { registerVehicleSchema, type RegisterVehicleSchema } from '@/src/lib/schemas';
import {
  getVehicleModels,
  REGISTRATION_VEHICLE_TYPES,
  VEHICLE_BRANDS,
  VEHICLE_COLORS,
} from '@/src/data/vehicleCatalog';
import * as vehiclesService from '@/src/services/vehicles';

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
  const { user } = useAuth();
  const router = useRouter();
  const insets = useSafeAreaInsets();

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [reviewValues, setReviewValues] = useState<RegisterVehicleSchema | null>(null);
  const [isRegistering, setIsRegistering] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);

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
    setSubmitError(null);
    void handleSubmit((values) => {
      setReviewValues(values);
    })();
  };

  const closeReview = () => {
    if (isRegistering) return;
    setReviewValues(null);
    setSubmitError(null);
  };

  const confirmRegistration = async () => {
    if (!reviewValues || isRegistering) return;
    if (!user) {
      setSubmitError('You need to be signed in to register a vehicle.');
      return;
    }

    setSubmitError(null);
    setIsRegistering(true);
    try {
      const vehicle = await vehiclesService.createVehicle(user.id, reviewValues);
      setReviewValues(null);
      router.replace(`/vehicles/${vehicle.id}`);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Failed to register vehicle');
    } finally {
      setIsRegistering(false);
    }
  };

  const handleDiscardPress = () => {
    if (!hasUnsavedChanges) {
      reset(EMPTY_FORM);
      setSubmitError(null);
      return;
    }
    setDiscardOpen(true);
  };

  const confirmDiscard = () => {
    reset(EMPTY_FORM);
    setSubmitError(null);
    setDiscardOpen(false);
  };

  const reviewColor = VEHICLE_COLORS.find((color) => color.value === reviewValues?.color);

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
              disabled={isRegistering}
            >
              Discard
            </Button>
            <Button
              className="px-4"
              style={{ flex: 1.4 }}
              onPress={openReview}
              loading={isRegistering}
            >
              Register Vehicle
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
          <FormField label="Plate number" error={errors.plateNumber?.message}>
            <Controller
              control={control}
              name="plateNumber"
              render={({ field: { onChange, onBlur, value } }) => (
                <Input
                  value={value ?? ''}
                  onChangeText={onChange}
                  onBlur={onBlur}
                  placeholder="ABC-1234"
                  autoCapitalize="characters"
                  invalid={!!errors.plateNumber}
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

          <FormField label="Vehicle image" error={errors.photoUrl?.message}>
            <Controller
              control={control}
              name="photoUrl"
              render={({ field: { onChange, value } }) => (
                <ImageUploadField
                  value={value || undefined}
                  onChange={(uri) => onChange(uri ?? '')}
                />
              )}
            />
          </FormField>
        </StyledView>
      </StyledView>

      <Modal
        visible={reviewValues !== null}
        transparent
        animationType="fade"
        onRequestClose={closeReview}
      >
        <StyledView className="flex-1 justify-end bg-black/40">
          <Pressable
            style={{ flex: 1 }}
            onPress={closeReview}
            disabled={isRegistering}
            accessibilityLabel="Close review"
          />
          {reviewValues ? (
            <StyledView
              className="max-h-[88%] rounded-t-3xl border-t border-border bg-background px-5 pt-4"
              style={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
            >
              <StyledView className="mb-4 flex-row items-start justify-between gap-4">
                <StyledView className="flex-1">
                  <StyledText className="text-xl font-semibold text-foreground">
                    Review vehicle details
                  </StyledText>
                  <StyledText className="mt-1 text-[15px] leading-6 text-muted-foreground">
                    Confirm the details before registering this vehicle.
                  </StyledText>
                </StyledView>
                <StyledPressable
                  onPress={closeReview}
                  disabled={isRegistering}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={8}
                  className="h-10 w-10 items-center justify-center rounded-full bg-muted"
                >
                  <X size={20} color="#334155" />
                </StyledPressable>
              </StyledView>

              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 8 }}
              >
                <StyledView className="gap-4">
                  {reviewValues.photoUrl ? (
                    <Image
                      source={{ uri: reviewValues.photoUrl }}
                      style={{ width: '100%', height: 180, borderRadius: 12 }}
                      resizeMode="cover"
                    />
                  ) : (
                    <StyledView className="h-28 items-center justify-center rounded-xl border border-border bg-muted/40">
                      <StyledText className="text-sm text-muted-foreground">
                        No vehicle image added
                      </StyledText>
                    </StyledView>
                  )}

                  <StyledView className="rounded-xl border border-border px-4">
                    <SummaryRow label="Plate number" value={reviewValues.plateNumber} />
                    <SummaryRow label="Vehicle type" value={reviewValues.type} />
                    <SummaryRow label="Brand" value={reviewValues.brand} />
                    <SummaryRow label="Model" value={reviewValues.model} />
                    <SummaryRow
                      label="Color"
                      value={reviewValues.color}
                      swatch={reviewColor?.swatch}
                      isLast
                    />
                  </StyledView>
                </StyledView>
              </ScrollView>

              {submitError ? (
                <StyledView className="mt-3 flex-row items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3">
                  <AlertCircle size={18} color="#DC2626" style={{ marginTop: 1 }} />
                  <StyledText className="flex-1 text-sm leading-5 text-destructive">
                    {submitError}
                  </StyledText>
                </StyledView>
              ) : null}

              <StyledView className="mt-4 flex-row gap-3">
                <Button
                  variant="outline"
                  className="px-4"
                  style={{ flex: 1 }}
                  onPress={closeReview}
                  disabled={isRegistering}
                >
                  Cancel
                </Button>
                <Button
                  className="px-4"
                  style={{ flex: 1.4 }}
                  onPress={() => void confirmRegistration()}
                  loading={isRegistering}
                >
                  Confirm
                </Button>
              </StyledView>
            </StyledView>
          ) : null}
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
              Your vehicle details have not been registered yet. This will clear all entered
              information.
            </StyledText>
            <StyledView className="mt-5 gap-3">
              <Button variant="destructive" onPress={confirmDiscard}>
                Discard Changes
              </Button>
              <Button variant="outline" onPress={() => setDiscardOpen(false)}>
                Cancel
              </Button>
            </StyledView>
          </StyledView>
        </StyledView>
      </Modal>
    </Screen>
  );
}

function SummaryRow({
  label,
  value,
  swatch,
  isLast = false,
}: {
  label: string;
  value: string;
  swatch?: string;
  isLast?: boolean;
}) {
  return (
    <StyledView
      className={`flex-row items-center justify-between gap-4 py-3 ${
        isLast ? '' : 'border-b border-border'
      }`}
    >
      <StyledText className="text-sm text-muted-foreground">{label}</StyledText>
      <StyledView className="flex-1 flex-row items-center justify-end gap-2">
        {swatch ? (
          <StyledView
            style={{ backgroundColor: swatch, borderColor: '#CBD5E1', borderWidth: 1 }}
            className="h-4 w-4 rounded-full"
          />
        ) : null}
        <StyledText
          className="text-right text-[15px] font-medium text-foreground"
          numberOfLines={2}
        >
          {value}
        </StyledText>
      </StyledView>
    </StyledView>
  );
}
