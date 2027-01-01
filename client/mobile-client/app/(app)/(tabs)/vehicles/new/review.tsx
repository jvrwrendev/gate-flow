import { useMemo, useState } from 'react';
import { Image, useWindowDimensions } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AlertCircle, Info, ShieldCheck } from 'lucide-react-native';
import { StyledText, StyledView } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Card } from '@/src/components/ui/card';
import { Screen } from '@/src/components/layout/screen';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { BottomActionBar } from '@/src/components/layout/bottom-action-bar';
import { useAuth } from '@/src/context/AuthContext';
import { registerVehicleSchema } from '@/src/lib/schemas';
import { VEHICLE_COLORS } from '@/src/data/vehicleCatalog';
import * as vehiclesService from '@/src/services/vehicles';

function firstParam(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

export default function ReviewVehicleScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{
    plateNumber?: string;
    type?: string;
    brand?: string;
    model?: string;
    color?: string;
    photoUrl?: string;
  }>();

  const [isRegistering, setIsRegistering] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [registrationDate] = useState(() => new Date());

  const vehicle = useMemo(() => {
    const parsed = registerVehicleSchema.safeParse({
      plateNumber: firstParam(params.plateNumber),
      type: firstParam(params.type),
      brand: firstParam(params.brand),
      model: firstParam(params.model),
      color: firstParam(params.color),
      photoUrl: firstParam(params.photoUrl),
    });
    return parsed.success ? parsed.data : null;
  }, [
    params.plateNumber,
    params.type,
    params.brand,
    params.model,
    params.color,
    params.photoUrl,
  ]);

  const registrationDateLabel = registrationDate.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
  });
  const colorSwatch = VEHICLE_COLORS.find((color) => color.value === vehicle?.color)?.swatch;
  const stackActions = width < 360;

  const handleBackToEdit = () => {
    if (isRegistering) return;
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/vehicles/new');
    }
  };

  const handleConfirm = async () => {
    if (!vehicle || isRegistering) return;
    if (!user) {
      setSubmitError('You need to be signed in to register a vehicle.');
      return;
    }

    setSubmitError(null);
    setIsRegistering(true);
    try {
      const created = await vehiclesService.createVehicle(user.id, vehicle);
      router.dismissTo('/vehicles');
      router.push({
        pathname: '/vehicles/[id]',
        params: { id: created.id, saved: 'registered' },
      });
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Failed to register vehicle');
    } finally {
      setIsRegistering(false);
    }
  };

  return (
    <Screen
      scroll
      className="bg-surface"
      footer={
        <BottomActionBar>
          <StyledView className={stackActions ? 'gap-3' : 'flex-row gap-3'}>
            <Button
              variant="outline"
              className={stackActions ? 'w-full' : 'px-3'}
              style={stackActions ? undefined : { flex: 1 }}
              onPress={handleBackToEdit}
              disabled={isRegistering}
            >
              Back to Edit
            </Button>
            <Button
              className={stackActions ? 'w-full' : 'px-3'}
              style={stackActions ? undefined : { flex: 1.4 }}
              onPress={() => void handleConfirm()}
              loading={isRegistering}
              disabled={!vehicle}
            >
              Confirm Registration
            </Button>
          </StyledView>
        </BottomActionBar>
      }
    >
      <StyledView className="px-5 pt-4">
        <ScreenHeader
          title="Review Vehicle Details"
          subtitle="Check your vehicle information before confirming registration."
          showBack
          onBack={handleBackToEdit}
          className="mb-5"
        />

        <StyledView className="mb-5 flex-row items-center gap-3 rounded-2xl border border-primary/15 bg-accent px-4 py-3.5">
          <StyledView className="h-10 w-10 items-center justify-center rounded-xl bg-white">
            <ShieldCheck size={20} color="#087FE8" />
          </StyledView>
          <StyledView className="flex-1">
            <StyledText className="text-[12px] font-semibold uppercase tracking-[1px] text-primary">
              Step 2 of 2
            </StyledText>
            <StyledText className="mt-0.5 text-[13px] leading-5 text-accent-foreground">
              Confirm your details to submit this vehicle for gate access approval.
            </StyledText>
          </StyledView>
        </StyledView>

        <StyledView className="gap-4">
          {!vehicle ? (
            <Card className="border-0 border-destructive/20 bg-destructive/5 p-4">
              <StyledView className="flex-row items-start gap-2.5">
                <AlertCircle size={18} color="#DC2626" style={{ marginTop: 1 }} />
                <StyledView className="flex-1">
                  <StyledText className="text-base font-semibold text-foreground">
                    Vehicle details unavailable
                  </StyledText>
                  <StyledText className="mt-1 text-sm leading-5 text-muted-foreground">
                    Go back to the form and review your entries before continuing.
                  </StyledText>
                </StyledView>
              </StyledView>
            </Card>
          ) : (
            <>
              <Card className="border-0 overflow-hidden p-0">
                {vehicle.photoUrl ? (
                  <Image
                    source={{ uri: vehicle.photoUrl }}
                    style={{ width: '100%', height: 210 }}
                    resizeMode="cover"
                  />
                ) : (
                  <StyledView className="h-32 items-center justify-center border-b border-border bg-muted/40">
                    <StyledText className="text-sm text-muted-foreground">
                      No vehicle image added
                    </StyledText>
                  </StyledView>
                )}

                <StyledView className="px-4">
                  <DetailRow label="Plate number" value={vehicle.plateNumber} />
                  <DetailRow label="Brand" value={vehicle.brand} />
                  <DetailRow label="Model" value={vehicle.model} />
                  <DetailRow label="Vehicle type" value={vehicle.type} />
                  <DetailRow label="Color" value={vehicle.color} swatch={colorSwatch} />
                  <DetailRow
                    label="Registration Date"
                    value={registrationDateLabel}
                    isLast
                  />
                </StyledView>
              </Card>

              <StyledView className="flex-row items-start gap-2.5 rounded-2xl border border-primary/15 bg-accent px-4 py-3.5">
                <Info size={18} color="#087FE8" style={{ marginTop: 1 }} />
                <StyledText className="flex-1 text-sm leading-5 text-accent-foreground">
                  Review your details carefully. Use Back to Edit to make changes before confirming
                  your registration.
                </StyledText>
              </StyledView>
            </>
          )}

          {submitError ? (
            <StyledView className="flex-row items-start gap-2.5 rounded-2xl border border-destructive/20 bg-destructive/5 px-4 py-3.5">
              <AlertCircle size={18} color="#DC2626" style={{ marginTop: 1 }} />
              <StyledText className="flex-1 text-sm leading-5 text-destructive">
                {submitError}
              </StyledText>
            </StyledView>
          ) : null}
        </StyledView>
      </StyledView>
    </Screen>
  );
}

function DetailRow({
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
      className={`flex-row items-center justify-between gap-4 py-3.5 ${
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
