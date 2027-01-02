import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Image, Modal, Pressable } from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import {
  Calendar,
  CarFront,
  Check,
  Clock,
  FileText,
  Palette,
  Phone,
  Tag,
  Users,
  X,
} from 'lucide-react-native';
import { StyledView, StyledText, StyledPressable } from '@/src/components/ui/core';
import { Muted } from '@/src/components/ui/typography';
import { Button } from '@/src/components/ui/button';
import { Screen } from '@/src/components/layout/screen';
import { ScreenHeader } from '@/src/components/layout/screen-header';
import { VisitorDetailSkeleton } from '@/src/components/layout/screen-skeletons';
import { FadeInView } from '@/src/components/ui/skeleton';
import { ErrorState } from '@/src/components/layout/error-state';
import { StatusPill } from '@/src/components/shared/status-pill';
import { TopToast } from '@/src/components/shared/top-toast';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import { useAuth } from '@/src/context/AuthContext';
import * as visitorsService from '@/src/services/visitors';
import type { VisitorPass } from '@/src/types';
import { formatDateTime } from '@/src/lib/formatters';

const ICON_COLOR = '#64748B';
type DetailTab = 'details' | 'status';

export default function VisitorPassDetailScreen() {
  const { id, saved } = useLocalSearchParams<{ id: string; saved?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [previewOpen, setPreviewOpen] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [activeTab, setActiveTab] = useState<DetailTab>('details');
  const savedAction = Array.isArray(saved) ? saved[0] : saved;

  const { data: pass, loading, error, refetch } = useAsyncData<VisitorPass>({
    fetcher: useCallback(() => visitorsService.getVisitorPass(id), [id]),
  });

  useEffect(() => {
    if (savedAction === 'submitted') setSavedToast(true);
  }, [savedAction]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  if (loading && !pass) {
    return (
      <Screen scroll className="bg-background">
        <VisitorDetailSkeleton />
      </Screen>
    );
  }

  if (error || !pass || pass.hostUserId !== user?.id) {
    return (
      <Screen>
        <ErrorState message={error instanceof Error ? error.message : error || 'You do not have access to this visitor pass.'} onRetry={refetch} />
      </Screen>
    );
  }

  const statusInfo = getStatusInfo(pass);
  const goHome = () => router.replace('/');

  return (
    <Screen
      scroll
      className="bg-background"
      footer={
        <StyledView className="border-t border-border/60 bg-background px-5 pb-4 pt-3">
          <Button onPress={goHome}>Back to Home</Button>
        </StyledView>
      }
      toast={
        <TopToast
          visible={savedToast}
          title="Request submitted"
          message="Your visitor pass request has been sent for approval."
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
            title="Visitor pass details"
            subtitle="Review visitor and vehicle access information"
            showBack
            className="mb-5"
          />

          {pass.vehiclePhotoUrl ? (
            <Pressable
              onPress={() => setPreviewOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="Preview vehicle image"
              className="mb-6"
            >
              <Image
                source={{ uri: pass.vehiclePhotoUrl }}
                style={{ width: '100%', height: 220, borderRadius: 16 }}
                resizeMode="cover"
              />
              <StyledView className="absolute bottom-3 right-3 rounded-full bg-black/55 px-3 py-1.5">
                <StyledText className="text-[12px] font-medium text-white">Tap to preview</StyledText>
              </StyledView>
            </Pressable>
          ) : (
            <StyledView className="mb-6 h-[140px] items-center justify-center gap-2 rounded-2xl bg-muted">
              <CarFront size={34} color="#94A3B8" />
              <StyledText className="text-sm font-medium text-muted-foreground">No vehicle image</StyledText>
            </StyledView>
          )}

          <StyledView className="mb-5 gap-1.5">
            <StyledView className="flex-row items-start justify-between gap-3">
              <StyledText className="flex-1 text-[26px] font-bold tracking-tight text-foreground">
                {pass.visitorName}
              </StyledText>
              <StatusPill status={pass.status} />
            </StyledView>
            <StyledText className="text-[15px] text-muted-foreground">
              {pass.vehiclePlate} · {pass.vehicleBrand} {pass.vehicleModel}
            </StyledText>
          </StyledView>

          <StyledView className="mb-5 flex-row border-b border-border/60">
            <TabButton
              label="Details"
              active={activeTab === 'details'}
              onPress={() => setActiveTab('details')}
            />
            <TabButton
              label="Pass status"
              active={activeTab === 'status'}
              onPress={() => setActiveTab('status')}
            />
          </StyledView>

          {activeTab === 'details' ? (
            <StyledView className="gap-1 pb-4">
              <DetailRow icon={<Users size={16} color={ICON_COLOR} />} label="Visitor name" value={pass.visitorName} />
              {pass.visitorPhone ? (
                <DetailRow icon={<Phone size={16} color={ICON_COLOR} />} label="Phone" value={pass.visitorPhone} />
              ) : null}
              <DetailRow icon={<FileText size={16} color={ICON_COLOR} />} label="Purpose" value={pass.purpose} />
              <DetailRow icon={<Tag size={16} color={ICON_COLOR} />} label="Vehicle plate" value={pass.vehiclePlate} />
              <DetailRow icon={<CarFront size={16} color={ICON_COLOR} />} label="Vehicle type" value={pass.vehicleType} />
              <DetailRow icon={<Tag size={16} color={ICON_COLOR} />} label="Vehicle brand" value={pass.vehicleBrand} />
              <DetailRow icon={<Tag size={16} color={ICON_COLOR} />} label="Vehicle model" value={pass.vehicleModel} />
              <DetailRow icon={<Palette size={16} color={ICON_COLOR} />} label="Vehicle color" value={pass.vehicleColor} />
              <DetailRow icon={<Calendar size={16} color={ICON_COLOR} />} label="Start" value={formatDateTime(pass.scheduledStart)} />
              <DetailRow icon={<Calendar size={16} color={ICON_COLOR} />} label="End" value={formatDateTime(pass.scheduledEnd)} />
              <DetailRow icon={<Calendar size={16} color={ICON_COLOR} />} label="Requested" value={formatDateTime(pass.requestedAt)} />
              {pass.reviewedAt ? (
                <DetailRow icon={<Calendar size={16} color={ICON_COLOR} />} label="Reviewed" value={formatDateTime(pass.reviewedAt)} />
              ) : null}
              {pass.notes ? (
                <DetailRow icon={<FileText size={16} color={ICON_COLOR} />} label="Notes" value={pass.notes} />
              ) : null}
            </StyledView>
          ) : (
            <StyledView className="gap-5 pb-4">
              <StyledView className="gap-1.5">
                <StyledView className="flex-row items-center justify-between gap-3">
                  <StyledText className="text-[15px] font-semibold text-foreground">Current status</StyledText>
                  <StatusPill status={pass.status} />
                </StyledView>
                <StyledText className="text-sm leading-6 text-muted-foreground">{statusInfo.description}</StyledText>
                {statusInfo.detail ? (
                  <StyledText className="text-[13px] text-muted-foreground">{statusInfo.detail}</StyledText>
                ) : null}
              </StyledView>

              {pass.status === 'REJECTED' && pass.notes ? (
                <StyledView className="gap-1">
                  <StyledText className="text-sm font-semibold text-destructive">Review notes</StyledText>
                  <StyledText className="text-sm leading-6 text-foreground">{pass.notes}</StyledText>
                </StyledView>
              ) : null}

              <StyledView>
                <StyledText className="mb-3 text-[15px] font-semibold text-foreground">Pass timeline</StyledText>
                <PassTimeline pass={pass} />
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
            {pass.vehiclePhotoUrl ? (
              <Image
                source={{ uri: pass.vehiclePhotoUrl }}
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

function PassTimeline({ pass }: { pass: VisitorPass }) {
  const isFinal = pass.status === 'APPROVED' || pass.status === 'REJECTED' || pass.status === 'USED' || pass.status === 'EXPIRED';
  const isUnderReview = pass.status === 'UNDER_REVIEW';
  const decisionLabel =
    pass.status === 'APPROVED' || pass.status === 'USED'
      ? 'Approved'
      : pass.status === 'REJECTED'
        ? 'Rejected'
        : pass.status === 'EXPIRED'
          ? 'Expired'
          : 'Decision';

  const steps: Array<{
    label: string;
    description: string;
    timestamp?: string;
    state: 'done' | 'current' | 'pending' | 'danger';
  }> = [
    {
      label: 'Request submitted',
      description: 'Visitor pass request has been received.',
      timestamp: `Requested ${formatDateTime(pass.requestedAt)}`,
      state: 'done',
    },
    {
      label: 'Review',
      description: isFinal
        ? 'The request has been reviewed by the management team.'
        : isUnderReview
          ? 'Your request is currently being reviewed.'
          : 'Awaiting review from the management team.',
      timestamp: pass.reviewedAt ? `Reviewed ${formatDateTime(pass.reviewedAt)}` : undefined,
      state: isFinal ? (pass.status === 'REJECTED' ? 'danger' : 'done') : 'current',
    },
    {
      label: decisionLabel,
      description:
        pass.status === 'APPROVED'
          ? 'This visitor pass is approved for the scheduled access window.'
          : pass.status === 'REJECTED'
            ? 'This visitor pass request was not approved.'
            : pass.status === 'USED'
              ? 'This visitor pass has been used for gate access.'
              : pass.status === 'EXPIRED'
                ? 'This visitor pass has passed its scheduled access window.'
                : 'Final decision will appear here once review is complete.',
      timestamp:
        pass.status === 'EXPIRED'
          ? `Expired ${formatDateTime(pass.scheduledEnd)}`
          : isFinal && pass.reviewedAt
            ? `${decisionLabel} ${formatDateTime(pass.reviewedAt)}`
            : undefined,
      state:
        pass.status === 'REJECTED'
          ? 'danger'
          : isFinal
            ? 'done'
            : 'pending',
    },
  ];

  return (
    <StyledView className="gap-0">
      {steps.map((step, idx) => {
        const isLast = idx === steps.length - 1;
        const isDone = step.state === 'done';
        const isDanger = step.state === 'danger';
        const isCurrent = step.state === 'current';
        const nodeClass = isDanger
          ? 'border-destructive bg-destructive'
          : isDone || isCurrent
            ? 'border-primary bg-primary'
            : 'border-border bg-background';
        const lineClass = isDone && idx < steps.length - 1 ? 'bg-primary' : 'bg-border';

        return (
          <StyledView key={step.label} className="flex-row gap-4">
            <StyledView className="items-center">
              <StyledView className={`h-10 w-10 items-center justify-center rounded-full border-2 ${nodeClass}`}>
                {isDanger ? (
                  <X size={16} color="#ffffff" />
                ) : isDone ? (
                  <Check size={16} color="#ffffff" />
                ) : isCurrent ? (
                  <Clock size={16} color="#ffffff" />
                ) : (
                  <StyledText className="text-[13px] font-semibold text-muted-foreground">{idx + 1}</StyledText>
                )}
              </StyledView>
              {!isLast ? <StyledView className={`mt-1 min-h-[44px] w-[2px] flex-1 ${lineClass}`} /> : null}
            </StyledView>

            <StyledView className={`flex-1 ${isLast ? 'pb-0' : 'pb-6'}`}>
              <StyledView className="flex-row flex-wrap items-center gap-2">
                <StyledText
                  className={`text-[15px] font-semibold ${
                    step.state === 'pending' ? 'text-muted-foreground' : 'text-foreground'
                  }`}
                >
                  {step.label}
                </StyledText>
                {isCurrent ? (
                  <StyledView className="rounded-full bg-primary/10 px-2.5 py-1">
                    <StyledText className="text-[12px] font-medium text-primary">Current</StyledText>
                  </StyledView>
                ) : null}
                {isDanger ? (
                  <StyledView className="rounded-full bg-destructive/10 px-2.5 py-1">
                    <StyledText className="text-[12px] font-medium text-destructive">Review notes</StyledText>
                  </StyledView>
                ) : null}
              </StyledView>
              <StyledText
                className={`mt-1 text-[14px] leading-6 ${
                  isDanger ? 'text-foreground' : 'text-muted-foreground'
                }`}
              >
                {step.description}
              </StyledText>
              {step.timestamp ? (
                <StyledText className="mt-2 text-[13px] text-muted-foreground">{step.timestamp}</StyledText>
              ) : null}
            </StyledView>
          </StyledView>
        );
      })}
    </StyledView>
  );
}

function getStatusInfo(pass: VisitorPass) {
  switch (pass.status) {
    case 'PENDING':
      return {
        description: 'Your visitor pass request has been submitted and is awaiting review.',
        detail: `Requested on ${formatDateTime(pass.requestedAt)}.`,
      };
    case 'UNDER_REVIEW':
      return {
        description: 'The management team is currently reviewing this visitor pass request.',
        detail: `Requested on ${formatDateTime(pass.requestedAt)}.`,
      };
    case 'APPROVED':
      return {
        description: 'This visitor pass is approved for the scheduled access window.',
        detail: `Valid ${formatDateTime(pass.scheduledStart)} – ${formatDateTime(pass.scheduledEnd)}.`,
      };
    case 'REJECTED':
      return {
        description: 'This visitor pass request was reviewed and was not approved.',
        detail: pass.reviewedAt ? `Reviewed on ${formatDateTime(pass.reviewedAt)}.` : undefined,
      };
    case 'USED':
      return {
        description: 'This visitor pass has already been used for gate access.',
        detail: pass.reviewedAt ? `Approved on ${formatDateTime(pass.reviewedAt)}.` : undefined,
      };
    case 'EXPIRED':
      return {
        description: 'This visitor pass has passed its scheduled access window.',
        detail: `Expired on ${formatDateTime(pass.scheduledEnd)}.`,
      };
    default:
      return { description: 'Status information is unavailable.', detail: undefined };
  }
}
