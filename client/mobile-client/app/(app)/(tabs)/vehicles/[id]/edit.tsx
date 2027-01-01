import { useEffect, useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { AlertCircle } from 'lucide-react-native';
import { StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Screen } from '@/src/components/layout/screen';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { VehicleFormFooterSkeleton, VehicleFormSkeleton } from '@/src/components/layout/screen-skeletons';
import { FadeInView } from '@/src/components/ui/skeleton';
import { ErrorState } from '@/src/components/layout/error-state';
import { VehicleFormFields } from '@/src/components/vehicles/vehicle-form-fields';
import { useVehiclePlateScan } from '@/src/hooks/useVehiclePlateScan';
import { useAuth } from '@/src/context/AuthContext';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { registerVehicleSchema, type RegisterVehicleSchema } from '@/src/lib/schemas';
import {
  REGISTRATION_VEHICLE_TYPES,
} from '@/src/data/vehicleCatalog';
import * as vehiclesService from '@/src/services/vehicles';
import type { Vehicle } from '@/src/types';

const EDITABLE_STATUSES = new Set<Vehicle['status']>(['PENDING_VERIFICATION', 'REJECTED']);

const EMPTY_FORM = {
  plateNumber: '',
  brand: '',
  model: '',
  color: '',
  photoUrl: '',
};

export default function EditVehicleScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  const { data: vehicle, loading, error: loadError, refetch } = useAsyncData<Vehicle>({
    fetcher: () => vehiclesService.getVehicle(id),
  });

  const form = useForm<RegisterVehicleSchema>({
    resolver: zodResolver(registerVehicleSchema),
    defaultValues: EMPTY_FORM,
  });
  const scan = useVehiclePlateScan(form);
  const { reset, handleSubmit, formState: { isSubmitting } } = form;

  useEffect(() => {
    if (!vehicle) return;
    reset({
      plateNumber: vehicle.plateNumber,
      type: vehicle.type,
      brand: vehicle.brand,
      model: vehicle.model,
      color: vehicle.color,
      photoUrl: vehicle.photoUrl ?? '',
    });
  }, [vehicle, reset]);

  const typeOptions = useMemo(() => {
    const options: { label: string; value: string }[] = REGISTRATION_VEHICLE_TYPES.map((type) => ({
      label: type,
      value: type,
    }));
    if (vehicle && !options.some((option) => option.value === vehicle.type)) {
      options.push({ label: vehicle.type, value: vehicle.type });
    }
    return options;
  }, [vehicle]);

  const onSubmit = async (data: RegisterVehicleSchema) => {
    if (!user || !vehicle) return;
    setError(null);
    try {
      const updated = await vehiclesService.updateVehicle(vehicle.id, user.id, data);
      router.replace({
        pathname: '/vehicles/[id]',
        params: { id: updated.id, saved: 'updated' },
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to update vehicle');
    }
  };

  if (loading && !vehicle) {
    return (
      <Screen
        scroll
        className="bg-background"
        footer={<VehicleFormFooterSkeleton />}
      >
        <VehicleFormSkeleton />
      </Screen>
    );
  }

  if (loadError || !vehicle || vehicle.ownerId !== user?.id) {
    return (
      <Screen className="bg-background">
        <ErrorState
          message={
            loadError instanceof Error
              ? loadError.message
              : loadError || 'You do not have access to this vehicle.'
          }
          onRetry={refetch}
        />
      </Screen>
    );
  }

  const canEdit = EDITABLE_STATUSES.has(vehicle.status);

  return (
    <Screen
      scroll
      avoidKeyboard
      keyboardShouldPersistTaps="handled"
      className="bg-background"
      footer={
        canEdit ? (
          <BottomActionBar>
            <StyledView className="flex-row gap-3">
              <Button
                variant="outline"
                className="px-4"
                style={{ flex: 1 }}
                onPress={() => router.back()}
                disabled={isSubmitting}
              >
                Cancel
              </Button>
              <Button
                className="px-4"
                style={{ flex: 1.4 }}
                loading={isSubmitting}
                disabled={isSubmitting || scan.isScanning}
                onPress={() => void handleSubmit(onSubmit)()}
              >
                {scan.isScanning ? 'Scanning Plate…' : 'Save changes'}
              </Button>
            </StyledView>
          </BottomActionBar>
        ) : undefined
      }
    >
      <FadeInView>
      <StyledView className="px-5 pt-4">
        <ScreenHeader
          title="Edit Vehicle"
          subtitle="Update your vehicle details and image"
          showBack
          className="mb-6"
        />

        {!canEdit ? (
          <StyledView className="items-start gap-3">
            <AlertCircle size={28} color="#64748B" />
            <StyledText className="text-lg font-semibold text-foreground">
              This vehicle cannot be edited
            </StyledText>
            <StyledText className="text-[15px] leading-6 text-muted-foreground">
              Vehicle details can only be updated while the registration is pending verification
              or after a rejection.
            </StyledText>
            <Button variant="outline" className="mt-2" onPress={() => router.back()}>
              Back to vehicle details
            </Button>
          </StyledView>
        ) : (
          <>
            <VehicleFormFields form={form} scan={scan} typeOptions={typeOptions} />

            {error ? (
              <StyledView className="mt-4 flex-row items-start gap-2.5 rounded-xl border border-destructive/20 bg-destructive/5 px-4 py-3.5">
                <AlertCircle size={18} color="#DC2626" style={{ marginTop: 1 }} />
                <StyledText className="flex-1 text-sm leading-5 text-destructive">
                  {error}
                </StyledText>
              </StyledView>
            ) : null}
          </>
        )}
      </StyledView>
      </FadeInView>
    </Screen>
  );
}
