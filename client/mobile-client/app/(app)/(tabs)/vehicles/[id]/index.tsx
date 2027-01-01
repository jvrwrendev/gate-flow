import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Image, Modal, Pressable } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Calendar,
  CarFront,
  Palette,
  ShieldCheck,
  Tag,
  X,
} from 'lucide-react-native';
import { StyledView, StyledText, StyledPressable } from '@/src/components/ui/core';
import { Muted } from '@/src/components/ui/typography';
import { Button } from '@/src/components/ui/button';
import { Screen } from '@/src/components/layout/screen';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { VehicleDetailSkeleton } from '@/src/components/layout/screen-skeletons';
import { FadeInView } from '@/src/components/ui/skeleton';
import { ErrorState } from '@/src/components/layout/error-state';
import { StatusPill } from '@/src/components/shared/status-pill';
import { ApprovalTimeline } from '@/src/components/shared/approval-timeline';
import { TopToast } from '@/src/components/shared/top-toast';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useAuth } from '@/src/context/AuthContext';
import * as vehiclesService from '@/src/services/vehicles';
import type { Vehicle } from '@/src/types';
import { formatDate, formatDateTime } from '@/src/lib/formatters';

const EDITABLE_STATUSES = new Set<Vehicle['status']>(['PENDING_VERIFICATION', 'REJECTED']);
type DetailTab = 'details' | 'status';

export default function VehicleDetailScreen() {
  const { id, saved } = useLocalSearchParams<{ id: string; saved?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [activeTab, setActiveTab] = useState<DetailTab>('details');
  const savedAction = Array.isArray(saved) ? saved[0] : saved;

  const { data: vehicle, loading, error, refetch } = useAsyncData<Vehicle>({
    fetcher: useCallback(() => vehiclesService.getVehicle(id), [id]),
  });

  useEffect(() => {
    if (savedAction === 'registered' || savedAction === 'updated') {
      setSavedToast(true);
    }
  }, [savedAction]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  if (loading && !vehicle) {
    return (
      <Screen scroll className="bg-background">
        <VehicleDetailSkeleton />
      </Screen>
    );
  }

  if (error || !vehicle || vehicle.ownerId !== user?.id) {
    return (
      <Screen>
        <ErrorState message={error instanceof Error ? error.message : error || 'You do not have access to this vehicle.'} onRetry={refetch} />
      </Screen>
    );
  }

  const canEdit = vehicle.ownerId === user?.id && EDITABLE_STATUSES.has(vehicle.status);
  const statusInfo = getStatusInfo(vehicle);

  return (
    <Screen
      scroll
      className="bg-background"
      toast={
        <TopToast
          visible={savedToast}
          title={savedAction === 'registered' ? 'Registered successfully' : 'Saved successfully'}
          message={
            savedAction === 'registered'
              ? 'Your vehicle has been submitted for verification.'
              : 'Your vehicle details have been updated.'
          }
          onDismiss={() => {
            setSavedToast(false);
            router.setParams({ saved: '' });
          }}
        />
      }
    >
      <FadeInView>
      <StyledView className="px-5 pt-4">
        <ScreenHeader
          title="Vehicle details"
          subtitle="Review registration information and status"
          showBack
          className="mb-5"
          rightAction={
            canEdit ? (
              <Button size="sm" className="px-4" onPress={() => router.push(`/vehicles/${vehicle.id}/edit`)}>
                Edit Vehicle
              </Button>
            ) : undefined
          }
        />

        {vehicle.photoUrl ? (
          <Pressable
            onPress={() => setPreviewOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Preview vehicle image"
            className="mb-6"
          >
            <Image
              source={{ uri: vehicle.photoUrl }}
              style={{ width: '100%', height: 220, borderRadius: 16 }}
              resizeMode="cover"
            />
            <StyledView className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1.5">
              <StyledText className="text-[12px] font-medium text-white">Tap to preview</StyledText>
            </StyledView>
          </Pressable>
        ) : (
          <StyledView className="mb-6 h-[140px] items-center justify-center gap-2">
            <CarFront size={34} color="#94A3B8" />
            <StyledText className="text-sm font-medium text-muted-foreground">No vehicle image</StyledText>
          </StyledView>
        )}

        <StyledView className="mb-5 gap-1.5">
          <StyledView className="flex-row items-start justify-between gap-3">
            <StyledText className="flex-1 text-[26px] font-bold tracking-wide text-foreground">
              {vehicle.plateNumber}
            </StyledText>
            <StatusPill status={vehicle.status} />
          </StyledView>
          <StyledText className="text-[15px] text-muted-foreground">
            {vehicle.brand} {vehicle.model} · {vehicle.type}
          </StyledText>
        </StyledView>

        <StyledView className="mb-5 flex-row border-b border-border/60">
          <TabButton
            label="Details"
            active={activeTab === 'details'}
            onPress={() => setActiveTab('details')}
          />
          <TabButton
            label="Registration status"
            active={activeTab === 'status'}
            onPress={() => setActiveTab('status')}
          />
        </StyledView>

        {activeTab === 'details' ? (
          <StyledView className="gap-1 pb-4">
            <DetailRow icon={<Tag size={16} color="#64748B" />} label="Plate number" value={vehicle.plateNumber} />
            <DetailRow icon={<CarFront size={16} color="#64748B" />} label="Vehicle type" value={vehicle.type} />
            <DetailRow icon={<ShieldCheck size={16} color="#64748B" />} label="Brand" value={vehicle.brand} />
            <DetailRow icon={<Tag size={16} color="#64748B" />} label="Model" value={vehicle.model} />
            <DetailRow icon={<Palette size={16} color="#64748B" />} label="Color" value={vehicle.color} />
            <DetailRow icon={<Calendar size={16} color="#64748B" />} label="Registration date" value={formatDate(vehicle.submittedAt)} />
            {vehicle.reviewedAt ? (
              <DetailRow icon={<Calendar size={16} color="#64748B" />} label="Reviewed date" value={formatDate(vehicle.reviewedAt)} />
            ) : null}
          </StyledView>
        ) : (
          <StyledView className="gap-5 pb-4">
            <StyledView className="gap-1.5">
              <StyledView className="flex-row items-center justify-between gap-3">
                <StyledText className="text-[15px] font-semibold text-foreground">Current status</StyledText>
                <StatusPill status={vehicle.status} />
              </StyledView>
              <StyledText className="text-sm leading-6 text-muted-foreground">{statusInfo.description}</StyledText>
              {statusInfo.detail ? (
                <StyledText className="text-[13px] text-muted-foreground">{statusInfo.detail}</StyledText>
              ) : null}
            </StyledView>

            {(vehicle.status === 'REJECTED' || vehicle.status === 'SUSPENDED') && vehicle.rejectionReason ? (
              <StyledView className="gap-1">
                <StyledText className="text-sm font-semibold text-destructive">
                  {vehicle.status === 'SUSPENDED' ? 'Suspension reason' : 'Rejection reason'}
                </StyledText>
                <StyledText className="text-sm leading-6 text-foreground">{vehicle.rejectionReason}</StyledText>
              </StyledView>
            ) : null}

            <StyledView>
              <StyledText className="mb-3 text-[15px] font-semibold text-foreground">Approval timeline</StyledText>
              <ApprovalTimeline vehicle={vehicle} />
            </StyledView>
          </StyledView>
        )}
      </StyledView>
      </FadeInView>

      <Modal visible={previewOpen} transparent animationType="fade" onRequestClose={() => setPreviewOpen(false)}>
        <StyledView className="flex-1 bg-black/95 px-5 pb-10 pt-14">
          <StyledView className="mb-4 flex-row items-center justify-between">
            <StyledText className="text-base font-semibold text-white">Vehicle image</StyledText>
            <StyledPressable
              onPress={() => setPreviewOpen(false)}
              className="h-11 w-11 items-center justify-center rounded-full bg-white/10"
              accessibilityRole="button"
              accessibilityLabel="Close image preview"
            >
              <X size={20} color="#ffffff" />
            </StyledPressable>
          </StyledView>
          <StyledView className="flex-1 items-center justify-center">
            {vehicle.photoUrl ? (
              <Image
                source={{ uri: vehicle.photoUrl }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="contain"
              />
            ) : null}
          </StyledView>
        </StyledView>
      </Modal>
    </Screen>
  );
}

function TabButton({
  label,
  active,
  onPress,
}: {
  label: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <StyledPressable
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
      className={`mr-6 pb-2.5 ${active ? 'border-b-2 border-primary' : ''}`}
    >
      <StyledText
        className={`text-[15px] ${
          active ? 'font-semibold text-primary' : 'font-medium text-muted-foreground'
        }`}
      >
        {label}
      </StyledText>
    </StyledPressable>
  );
}

function getStatusInfo(vehicle: Vehicle) {
  switch (vehicle.status) {
    case 'PENDING_VERIFICATION':
      return {
        description: 'Your vehicle details are being verified by the management team.',
        detail: `Submitted on ${formatDateTime(vehicle.submittedAt)}.`,
      };
    case 'PENDING_APPROVAL':
      return {
        description: 'Verification is complete. Your vehicle is awaiting final approval.',
        detail: vehicle.reviewedAt ? `Last updated on ${formatDateTime(vehicle.reviewedAt)}.` : undefined,
      };
    case 'APPROVED':
      return {
        description: 'Your vehicle is approved and authorized for gate access.',
        detail: vehicle.reviewedAt ? `Approved on ${formatDateTime(vehicle.reviewedAt)}.` : undefined,
      };
    case 'REJECTED':
      return {
        description: 'This vehicle registration was reviewed and requires attention.',
        detail: vehicle.reviewedAt ? `Reviewed on ${formatDateTime(vehicle.reviewedAt)}.` : undefined,
      };
    case 'SUSPENDED':
      return {
        description: 'This vehicle has been suspended and is not authorized for gate access.',
        detail: vehicle.reviewedAt ? `Suspended on ${formatDateTime(vehicle.reviewedAt)}.` : undefined,
      };
    default:
      return { description: 'Status information is unavailable.', detail: undefined };
  }
}

function DetailRow({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <StyledView className="flex-row items-center justify-between gap-4 border-b border-border/50 py-3.5">
      <StyledView className="flex-row items-center gap-2">
        {icon}
        <Muted className="text-sm">{label}</Muted>
      </StyledView>
      <StyledText className="flex-1 text-right text-[15px] font-medium text-foreground">{value}</StyledText>
    </StyledView>
  );
}
