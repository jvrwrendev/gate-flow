import { useCallback, useMemo, useState } from 'react';
import { ScrollView } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { StyledView, StyledText, StyledPressable } from '@/src/components/ui/core';
import { Button } from '@/src/components/ui/button';
import { Screen } from '@/src/components/layout/screen';
import { VehicleListSkeleton } from '@/src/components/layout/screen-skeletons';
import { FadeInView } from '@/src/components/ui/skeleton';
import { ErrorState } from '@/src/components/layout/error-state';
import { EmptyState } from '@/src/components/layout/empty-state';
import { VehicleCard } from '@/src/components/shared/vehicle-card';
import { useAuth } from '@/src/context/AuthContext';
import { useAsyncData } from '@/src/hooks/useAsyncData';
import * as vehiclesService from '@/src/services/vehicles';
import type { Vehicle } from '@/src/types';
import { Plus, Car } from 'lucide-react-native';

type StatusTab = 'all' | 'pending' | 'approved' | 'rejected' | 'suspended';

const STATUS_TABS: { id: StatusTab; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'pending', label: 'Pending' },
  { id: 'approved', label: 'Approved' },
  { id: 'rejected', label: 'Rejected' },
  { id: 'suspended', label: 'Suspended' },
];

function matchesTab(vehicle: Vehicle, tab: StatusTab): boolean {
  switch (tab) {
    case 'pending':
      return vehicle.status === 'PENDING_VERIFICATION' || vehicle.status === 'PENDING_APPROVAL';
    case 'approved':
      return vehicle.status === 'APPROVED';
    case 'rejected':
      return vehicle.status === 'REJECTED';
    case 'suspended':
      return vehicle.status === 'SUSPENDED';
    default:
      return true;
  }
}

export default function VehiclesScreen() {
  const { user } = useAuth();
  const router = useRouter();
  const [activeTab, setActiveTab] = useState<StatusTab>('all');

  const { data: vehicles, loading, error, refetch } = useAsyncData<Vehicle[]>({
    fetcher: useCallback(() => vehiclesService.listVehicles(user!.id), [user]),
  });

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [])
  );

  const list = useMemo(() => vehicles ?? [], [vehicles]);

  const counts = useMemo(() => {
    const result: Record<StatusTab, number> = {
      all: list.length,
      pending: 0,
      approved: 0,
      rejected: 0,
      suspended: 0,
    };
    for (const vehicle of list) {
      if (vehicle.status === 'PENDING_VERIFICATION' || vehicle.status === 'PENDING_APPROVAL') result.pending += 1;
      else if (vehicle.status === 'APPROVED') result.approved += 1;
      else if (vehicle.status === 'REJECTED') result.rejected += 1;
      else if (vehicle.status === 'SUSPENDED') result.suspended += 1;
    }
    return result;
  }, [list]);

  const filtered = useMemo(() => list.filter((v) => matchesTab(v, activeTab)), [list, activeTab]);

  if (loading && !vehicles) {
    return (
      <Screen scroll className="bg-background">
        <VehicleListSkeleton />
      </Screen>
    );
  }

  if (error) {
    return (
      <Screen className="bg-background">
        <ErrorState onRetry={refetch} />
      </Screen>
    );
  }

  return (
    <Screen scroll className="bg-background">
      <FadeInView>
        <StyledView className="gap-5 px-5 pt-4">
        <StyledView className="flex-row items-start justify-between gap-3">
          <StyledView className="flex-1 gap-1">
            <StyledText className="text-[30px] font-semibold tracking-tight text-foreground">
              My Vehicles
            </StyledText>
            <StyledText className="text-[15px] leading-6 text-muted-foreground">
              Register and manage vehicles for gate access
            </StyledText>
          </StyledView>
          <Button
            size="sm"
            className="h-11 px-4"
            onPress={() => router.push('/vehicles/new')}
          >
            <Plus size={16} color="#ffffff" />
            <StyledText className="ml-1 text-sm font-medium text-primary-foreground">Add</StyledText>
          </Button>
        </StyledView>

        {list.length === 0 ? (
          <EmptyState
            icon={<Car size={24} color="#64748B" />}
            title="No vehicles yet"
            description="Register your vehicle to start using gate access."
            actionLabel="Register vehicle"
            onAction={() => router.push('/vehicles/new')}
          />
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingRight: 4 }}
            >
              {STATUS_TABS.map((tab) => {
                const active = activeTab === tab.id;
                const count = counts[tab.id];
                if (tab.id !== 'all' && count === 0) return null;
                return (
                  <StyledPressable
                    key={tab.id}
                    onPress={() => setActiveTab(tab.id)}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: active }}
                    className={`flex-row items-center gap-1.5 rounded-full px-4 py-2 ${
                      active ? 'bg-primary' : 'border border-border bg-card'
                    }`}
                  >
                    <StyledText
                      className={`text-sm font-medium ${
                        active ? 'text-primary-foreground' : 'text-muted-foreground'
                      }`}
                    >
                      {tab.label}
                    </StyledText>
                    <StyledView
                      className={`min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 ${
                        active ? 'bg-white/20' : 'bg-muted'
                      }`}
                    >
                      <StyledText
                        className={`text-[11px] font-semibold ${
                          active ? 'text-primary-foreground' : 'text-muted-foreground'
                        }`}
                      >
                        {count}
                      </StyledText>
                    </StyledView>
                  </StyledPressable>
                );
              })}
            </ScrollView>

            {filtered.length === 0 ? (
              <StyledView className="items-center gap-2 rounded-2xl border border-border bg-card px-5 py-10">
                <Car size={26} color="#94A3B8" />
                <StyledText className="text-base font-semibold text-foreground">
                  No {STATUS_TABS.find((t) => t.id === activeTab)?.label.toLowerCase()} vehicles
                </StyledText>
                <StyledText className="text-center text-sm text-muted-foreground">
                  Try another status filter to see your other vehicles.
                </StyledText>
              </StyledView>
            ) : (
              <StyledView>
                {filtered.map((vehicle) => (
                  <VehicleCard
                    key={vehicle.id}
                    vehicle={vehicle}
                    onPress={() => router.push(`/vehicles/${vehicle.id}`)}
                  />
                ))}
              </StyledView>
            )}
          </>
        )}
        </StyledView>
      </FadeInView>
    </Screen>
  );
}
