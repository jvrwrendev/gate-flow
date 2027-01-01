import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { StyledView, StyledText } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Card, CardContent } from '@/src/components/ui/card';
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
import { Users } from 'lucide-react-native';

export default function VisitorPassDetailScreen() {
  const { id, saved } = useLocalSearchParams<{ id: string; saved?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const [savedToast, setSavedToast] = useState(false);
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
    }, [])
  );

  if (loading && !pass) {
    return (
      <Screen scroll className="bg-surface">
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

  return (
    <Screen
      scroll
      className="bg-surface"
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
        <ScreenHeader title="Visitor pass details" subtitle="Review visitor access information" showBack className="mb-5" />

        <StyledView className="mb-6 items-center">
          <StyledView className="mb-4 h-20 w-20 items-center justify-center rounded-full bg-accent">
            <Users size={36} color="#0B2348" />
          </StyledView>
          <StyledText className="text-center text-2xl font-semibold tracking-tight text-foreground">{pass.visitorName}</StyledText>
          <StyledView className="mt-2">
            <StatusPill status={pass.status} />
          </StyledView>
        </StyledView>

        <Card className="mb-4">
          <CardContent className="gap-3">
            <DetailRow label="Purpose" value={pass.purpose} />
            {pass.visitorPhone ? (
              <DetailRow label="Phone" value={pass.visitorPhone} />
            ) : null}
            <DetailRow label="Vehicle plate" value={pass.vehiclePlate} />
            <DetailRow label="Vehicle type" value={pass.vehicleType} />
            <DetailRow label="Vehicle brand" value={pass.vehicleBrand} />
            <DetailRow label="Vehicle model" value={pass.vehicleModel} />
            <DetailRow label="Vehicle color" value={pass.vehicleColor} />
            <DetailRow label="Start" value={formatDateTime(pass.scheduledStart)} />
            <DetailRow label="End" value={formatDateTime(pass.scheduledEnd)} />
            <DetailRow label="Requested" value={formatDateTime(pass.requestedAt)} />
            {pass.reviewedAt ? (
              <DetailRow label="Reviewed" value={formatDateTime(pass.reviewedAt)} />
            ) : null}
            {pass.notes ? <DetailRow label="Notes" value={pass.notes} /> : null}
          </CardContent>
        </Card>

        <Button variant="outline" onPress={() => router.push('/visitor')}>
          Back to visitor passes
        </Button>
      </StyledView>
      </FadeInView>
    </Screen>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <StyledView className="flex-row justify-between">
      <StyledText className="text-sm text-muted-foreground">{label}</StyledText>
      <StyledText className="max-w-[60%] text-right text-sm font-medium text-foreground">
        {value}
      </StyledText>
    </StyledView>
  );
}
