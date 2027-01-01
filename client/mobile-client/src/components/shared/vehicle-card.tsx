import { Image } from 'react-native';
import { Calendar, CarFront, ChevronRight, Palette } from 'lucide-react-native';
import { Card, CardContent } from '@/src/components/ui/card';
import { StyledView, StyledText, StyledPressable } from '@/src/components/ui/core';
import { StatusPill } from './status-pill';
import { formatDate } from '@/src/lib/formatters';
import type { Vehicle } from '@/src/types';

interface VehicleCardProps {
  vehicle: Vehicle;
  onPress?: () => void;
}

export function VehicleCard({ vehicle, onPress }: VehicleCardProps) {
  return (
    <Card className="mb-3 overflow-hidden rounded-2xl p-0" elevated>
      <StyledPressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={`View details for ${vehicle.plateNumber}`}
      >
        <CardContent className="flex-row items-center gap-3.5 p-3">
          <StyledView className="h-[92px] w-[104px] overflow-hidden rounded-xl bg-slate-100">
            {vehicle.photoUrl ? (
              <Image
                source={{ uri: vehicle.photoUrl }}
                style={{ width: '100%', height: '100%' }}
                resizeMode="cover"
              />
            ) : (
              <StyledView className="h-full w-full items-center justify-center gap-1.5">
                <CarFront size={28} color="#94A3B8" />
                <StyledText className="text-[11px] font-medium text-slate-400">No photo</StyledText>
              </StyledView>
            )}
          </StyledView>

          <StyledView className="flex-1 gap-1.5">
            <StyledView className="flex-row items-start justify-between gap-2">
              <StyledText
                className="flex-1 text-[17px] font-bold tracking-wide text-foreground"
                numberOfLines={1}
              >
                {vehicle.plateNumber}
              </StyledText>
              <StatusPill status={vehicle.status} />
            </StyledView>

            <StyledText className="text-sm text-muted-foreground" numberOfLines={1}>
              {vehicle.brand} {vehicle.model} · {vehicle.type}
            </StyledText>

            <StyledView className="flex-row items-center gap-1">
              <Palette size={13} color="#64748B" />
              <StyledText className="text-[12px] text-muted-foreground">{vehicle.color}</StyledText>
            </StyledView>

            <StyledView className="mt-0.5 flex-row items-center justify-between">
              <StyledView className="flex-row items-center gap-1">
                <Calendar size={13} color="#64748B" />
                <StyledText className="text-[12px] text-muted-foreground">
                  Added {formatDate(vehicle.submittedAt)}
                </StyledText>
              </StyledView>
              <ChevronRight size={18} color="#94A3B8" />
            </StyledView>
          </StyledView>
        </CardContent>
      </StyledPressable>
    </Card>
  );
}
