import { useCallback } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import {
  StyledView,
  StyledText,
  StyledPressable,
} from '@/src/components/ui/core';
import { Card } from '@/src/components/ui/card';
import { Screen } from '@/src/components/layout/screen';
import { DashboardSkeleton } from '@/src/components/layout/screen-skeletons';
import { FadeInView } from '@/src/components/ui/skeleton';
import { ErrorState } from '@/src/components/layout/error-state';
import { EmptyState } from '@/src/components/layout/empty-state';
import { AccessAnalyticsCard } from '@/src/components/shared/access-analytics-card';
import { AccessLogItem } from '@/src/components/shared/access-log-item';
import { Avatar } from '@/src/components/shared/avatar';
import { StatusPill } from '@/src/components/shared/status-pill';
import { useAuth } from '@/src/context/AuthContext';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import * as vehiclesService from '@/src/services/vehicles';
import * as historyService from '@/src/services/history';
import * as notificationsService from '@/src/services/notifications';
import * as visitorsService from '@/src/services/visitors';
import type { Vehicle, AccessLog, Notification, VisitorPass } from '@/src/types';
import {
  Plus,
  Bell,
  History,
  ChevronRight,
  ShieldCheck,
  AlertTriangle,
  FilePlus2,
  Users,
} from 'lucide-react-native';

export default function DashboardScreen() {
  const { user } = useAuth();
  const router = useRouter();

  const vehiclesQuery = useAsyncData<Vehicle[]>({
    fetcher: useCallback(() => vehiclesService.listVehicles(user!.id), [user]),
  });
  const historyQuery = useAsyncData<AccessLog[]>({
    fetcher: useCallback(() => historyService.listAccessHistory(user!.id), [user]),
  });
  const notificationsQuery = useAsyncData<Notification[]>({
    fetcher: useCallback(() => notificationsService.listNotifications(user!.id), [user]),
  });
  const visitorsQuery = useAsyncData<VisitorPass[]>({
    fetcher: useCallback(() => visitorsService.listVisitorPasses(user!.id), [user]),
  });

  useFocusEffect(
    useCallback(() => {
      vehiclesQuery.refetch();
      historyQuery.refetch();
      notificationsQuery.refetch();
      visitorsQuery.refetch();
    }, [])
  );

  const loading =
    vehiclesQuery.loading || historyQuery.loading || notificationsQuery.loading || visitorsQuery.loading;
  const hasError =
    vehiclesQuery.error || historyQuery.error || notificationsQuery.error || visitorsQuery.error;

  if (loading && !vehiclesQuery.data) {
    return (
      <Screen scroll className="bg-surface">
        <DashboardSkeleton />
      </Screen>
    );
  }

  if (hasError) {
    return (
      <Screen className="bg-surface">
        <ErrorState
          onRetry={() => {
            vehiclesQuery.refetch();
            historyQuery.refetch();
            notificationsQuery.refetch();
            visitorsQuery.refetch();
          }}
        />
      </Screen>
    );
  }

  const vehicles = vehiclesQuery.data ?? [];
  const logs = historyQuery.data ?? [];
  const notifications = notificationsQuery.data ?? [];
  const passes = visitorsQuery.data ?? [];

  const approvedVehicles = vehicles.filter((v) => v.status === 'APPROVED');
  const pendingCount = vehicles.filter(
    (v) => v.status === 'PENDING_VERIFICATION' || v.status === 'PENDING_APPROVAL'
  ).length;
  const unreadCount = notifications.filter((n) => !n.read).length;
  const activePasses = passes.filter(
    (p) => p.status === 'APPROVED' || p.status === 'PENDING' || p.status === 'UNDER_REVIEW'
  ).length;
  const primaryVehicle = approvedVehicles[0] ?? vehicles[0];
  const firstName = user?.name?.split(' ')[0] ?? 'there';

  return (
    <Screen scroll className="bg-surface">
      <FadeInView>
        <StyledView className="gap-6 px-5 pb-4 pt-4">
        <StyledView className="flex-row items-start justify-between gap-3">
          <StyledView className="flex-1">
            <StyledText className="text-[28px] font-semibold tracking-tight text-foreground">
              Welcome back, {firstName}
            </StyledText>
            <StyledText className="mt-1 text-[15px] leading-6 text-muted-foreground">
              Here is your gate access overview.
            </StyledText>
          </StyledView>
          <StyledView className="flex-row items-center gap-2.5">
            <StyledPressable
              onPress={() => router.push('/notifications')}
              className="relative h-11 w-11 items-center justify-center rounded-2xl border border-border bg-white"
              accessibilityRole="button"
              accessibilityLabel="Notifications"
            >
              <Bell size={19} color="#003B80" />
              {unreadCount > 0 ? (
                <StyledView className="absolute right-2.5 top-2.5 h-2 w-2 rounded-full bg-primary" />
              ) : null}
            </StyledPressable>
            <StyledPressable
              onPress={() => router.push('/profile')}
              accessibilityRole="button"
              accessibilityLabel="Open profile"
            >
              <Avatar name={user?.name ?? 'User'} uri={user?.avatarUrl} size="md" />
            </StyledPressable>
          </StyledView>
        </StyledView>

        <StyledView
          className="overflow-hidden rounded-3xl bg-secondary p-5"
          style={{
            shadowColor: '#0B2348',
            shadowOffset: { width: 0, height: 8 },
            shadowOpacity: 0.16,
            shadowRadius: 20,
            elevation: 5,
          }}
        >
          <StyledView
            pointerEvents="none"
            className="absolute -right-16 -top-20 h-52 w-52 rounded-full bg-primary/30"
          />
          <StyledView
            pointerEvents="none"
            className="absolute -bottom-24 -left-12 h-52 w-52 rounded-full bg-white/5"
          />

          <StyledView className="flex-row items-start justify-between gap-3">
            <StyledView className="flex-1 flex-row items-center gap-3">
              <StyledView className="h-10 w-10 items-center justify-center rounded-2xl bg-white/10">
                <ShieldCheck size={20} color="#FFFFFF" />
              </StyledView>
              <StyledView className="flex-1">
                <StyledText className="text-[12px] font-semibold uppercase tracking-[1.2px] text-white/60">
                  Gate access
                </StyledText>
                <StyledText className="mt-0.5 text-xl font-semibold text-white">
                  {approvedVehicles.length > 0 ? 'Access ready' : 'Setup required'}
                </StyledText>
              </StyledView>
            </StyledView>
            {primaryVehicle ? <StatusPill status={primaryVehicle.status} /> : null}
          </StyledView>

          <StyledText className="mt-4 text-sm leading-5 text-white/75">
            {approvedVehicles.length > 0
              ? `${approvedVehicles.length} approved vehicle${approvedVehicles.length > 1 ? 's' : ''} ready for gate entry.`
              : 'Register and verify your vehicle to enable gate access.'}
          </StyledText>

          {primaryVehicle ? (
            <StyledView className="mt-5 flex-row items-end justify-between border-t border-white/10 pt-4">
              <StyledView className="flex-1 pr-3">
                <StyledText className="text-[11px] font-semibold uppercase tracking-[1.2px] text-white/55">
                  Primary vehicle
                </StyledText>
                <StyledText className="mt-1 text-2xl font-semibold tracking-[1.4px] text-white">
                  {primaryVehicle.plateNumber}
                </StyledText>
                <StyledText className="mt-1 text-[13px] text-white/70">
                  {primaryVehicle.brand} {primaryVehicle.model} · {primaryVehicle.color}
                </StyledText>
              </StyledView>
              <StyledPressable
                onPress={() => router.push('/vehicles')}
                accessibilityRole="button"
                accessibilityLabel="View vehicles"
                className="h-10 w-10 items-center justify-center rounded-full bg-white/10"
              >
                <ChevronRight size={19} color="#FFFFFF" />
              </StyledPressable>
            </StyledView>
          ) : null}

          <StyledView className="mt-5 flex-row items-center border-t border-white/10 pt-4">
            <HeroStat label="Approved" value={approvedVehicles.length} />
            <StyledView className="h-9 w-px bg-white/15" />
            <HeroStat label="Pending" value={pendingCount} />
            <StyledView className="h-9 w-px bg-white/15" />
            <HeroStat label="Active passes" value={activePasses} />
          </StyledView>
        </StyledView>

        {pendingCount > 0 ? (
          <StyledPressable
            onPress={() => router.push('/vehicles')}
            className="flex-row items-center gap-3 rounded-2xl bg-warning/10 px-4 py-3.5"
            accessibilityRole="button"
          >
            <StyledView className="h-10 w-10 items-center justify-center rounded-xl bg-warning/15">
              <AlertTriangle size={19} color="#B45309" />
            </StyledView>
            <StyledView className="flex-1">
              <StyledText className="text-sm font-semibold text-foreground">
                {pendingCount} vehicle{pendingCount > 1 ? 's' : ''} pending approval
              </StyledText>
              <StyledText className="mt-0.5 text-[13px] leading-5 text-muted-foreground">
                Security will review your request shortly.
              </StyledText>
            </StyledView>
            <ChevronRight size={18} color="#B45309" />
          </StyledPressable>
        ) : null}

        <StyledView className="gap-3">
          <StyledText className="text-[17px] font-semibold text-foreground">Quick actions</StyledText>
          <StyledView className="gap-2.5">
            <StyledView className="flex-row gap-2.5">
              <QuickActionTile
                icon={<Plus size={16} color="#087FE8" />}
                label="Register vehicle"
                onPress={() => router.push('/vehicles/new')}
              />
              <QuickActionTile
                icon={<FilePlus2 size={16} color="#087FE8" />}
                label="Visitor pass"
                onPress={() => router.push('/visitor/new')}
              />
            </StyledView>
            <StyledView className="flex-row gap-2.5">
              <QuickActionTile
                icon={<Users size={16} color="#087FE8" />}
                label="Visitor list"
                onPress={() => router.push('/visitor')}
              />
              <QuickActionTile
                icon={<Bell size={16} color="#087FE8" />}
                label="Notifications"
                onPress={() => router.push('/notifications')}
                badge={unreadCount}
              />
            </StyledView>
          </StyledView>
        </StyledView>

        <StyledView className="gap-3">
          <StyledView className="flex-row items-center justify-between">
            <StyledText className="text-[17px] font-semibold text-foreground">Access analytics</StyledText>
            <StyledPressable
              onPress={() => router.push('/history')}
              className="flex-row items-center gap-0.5"
              accessibilityRole="button"
            >
              <StyledText className="text-sm font-semibold text-primary">History</StyledText>
              <ChevronRight size={16} color="#087FE8" />
            </StyledPressable>
          </StyledView>
          <AccessAnalyticsCard logs={logs} />
        </StyledView>

        <StyledView className="gap-3">
          <StyledView className="flex-row items-center justify-between">
            <StyledText className="text-[17px] font-semibold text-foreground">Recent activity</StyledText>
            <StyledPressable
              onPress={() => router.push('/history')}
              className="flex-row items-center gap-0.5"
              accessibilityRole="button"
            >
              <StyledText className="text-sm font-semibold text-primary">See all</StyledText>
              <ChevronRight size={16} color="#087FE8" />
            </StyledPressable>
          </StyledView>
          {logs.length === 0 ? (
            <Card elevated className="p-0">
              <EmptyState
                icon={<History size={24} color="#64748B" />}
                title="No recent activity"
                description="Vehicle entries and exits will appear here."
              />
            </Card>
          ) : (
            <Card elevated className="p-0 px-4">
              {logs.slice(0, 5).map((log) => (
                <AccessLogItem key={log.id} log={log} variant="row" />
              ))}
            </Card>
          )}
        </StyledView>
        </StyledView>
      </FadeInView>
    </Screen>
  );
}

function HeroStat({ label, value }: { label: string; value: number }) {
  return (
    <StyledView className="flex-1 items-center px-2">
      <StyledText className="text-xl font-semibold text-white">{value}</StyledText>
      <StyledText className="mt-0.5 text-[12px] text-white/65">{label}</StyledText>
    </StyledView>
  );
}

function QuickActionTile({
  icon,
  label,
  onPress,
  badge = 0,
}: {
  icon: React.ReactNode;
  label: string;
  onPress: () => void;
  badge?: number;
}) {
  return (
    <StyledPressable
      onPress={onPress}
      className="h-[50px] flex-1 flex-row items-center gap-2 rounded-xl border border-border bg-white px-2.5 active:bg-slate-50"
      accessibilityRole="button"
      accessibilityLabel={badge > 0 ? `${label}, ${badge} unread` : label}
    >
      <StyledView className="relative h-7 w-7 items-center justify-center rounded-lg bg-accent">
        {icon}
        {badge > 0 ? (
          <StyledView className="absolute -right-1.5 -top-1.5 min-w-[16px] items-center justify-center rounded-full border border-white bg-primary px-1">
            <StyledText className="text-[9px] font-bold leading-[14px] text-white">
              {badge > 99 ? '99+' : badge}
            </StyledText>
          </StyledView>
        ) : null}
      </StyledView>
      <StyledText
        className="flex-1 text-[12px] font-semibold leading-4 text-foreground"
        numberOfLines={2}
      >
        {label}
      </StyledText>
    </StyledPressable>
  );
}
