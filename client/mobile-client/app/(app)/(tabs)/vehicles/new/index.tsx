import { useMemo, useState } from 'react';
import { Modal, Pressable } from 'react-native';
import { useRouter } from 'expo-router';
import { useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Screen } from '@/src/components/layout/screen';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import { VehicleFormFields } from '@/src/components/vehicles/vehicle-form-fields';
import { useVehiclePlateScan } from '@/src/hooks/useVehiclePlateScan';
import { registerVehicleSchema, type RegisterVehicleSchema } from '@/src/lib/schemas';

const EMPTY_FORM = {
  plateNumber: '',
  brand: '',
  model: '',
  color: '',
  photoUrl: '',
};

export default function NewVehicleScreen() {
  const router = useRouter();
  const [discardOpen, setDiscardOpen] = useState(false);

  const form = useForm<RegisterVehicleSchema>({
    resolver: zodResolver(registerVehicleSchema),
    defaultValues: EMPTY_FORM,
  });
  const scan = useVehiclePlateScan(form);

  const watchedValues = useWatch({ control: form.control }) as Partial<RegisterVehicleSchema>;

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

  const openReview = () => {
    if (scan.isScanning) return;
    void form.handleSubmit((values) => {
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

  const handleDiscardPress = () => {
    if (!hasUnsavedChanges) {
      form.reset(EMPTY_FORM);
      scan.clearPlateScan();
      return;
    }
    setDiscardOpen(true);
  };

  const confirmDiscard = () => {
    form.reset(EMPTY_FORM);
    scan.clearPlateScan();
    setDiscardOpen(false);
  };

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
              disabled={scan.isScanning}
            >
              {scan.isScanning ? 'Scanning Plate…' : 'Register Vehicle'}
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

        <VehicleFormFields form={form} scan={scan} />
      </StyledView>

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
