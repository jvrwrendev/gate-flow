import { Image } from 'react-native';
import { User } from 'lucide-react-native';
import { StyledView, StyledText } from '@/src/components/ui/core';
import { cn } from '@/src/lib/utils';

interface AvatarProps {
  name: string;
  uri?: string;
  size?: 'sm' | 'md' | 'lg';
  className?: string;
}

function initials(name: string) {
  return name
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

const sizeMap = {
  sm: 'h-8 w-8',
  md: 'h-12 w-12',
  lg: 'h-20 w-20',
};

const textMap = {
  sm: 'text-[13px]',
  md: 'text-sm',
  lg: 'text-2xl',
};

const sizePixels = {
  sm: 32,
  md: 48,
  lg: 80,
};

export function Avatar({ name, uri, size = 'md', className }: AvatarProps) {
  if (uri) {
    const pixels = sizePixels[size];
    return (
      <Image
        source={{ uri }}
        style={{
          width: pixels,
          height: pixels,
          borderRadius: pixels / 2,
          borderWidth: 1,
          borderColor: '#E2E8F0',
        }}
        className={className}
        resizeMode="cover"
      />
    );
  }

  return (
    <StyledView
      className={cn(
        'items-center justify-center rounded-full bg-accent',
        sizeMap[size],
        className
      )}
    >
      <StyledText className={cn('font-semibold text-accent-foreground', textMap[size])}>
        {initials(name)}
      </StyledText>
    </StyledView>
  );
}

export function AvatarPlaceholder({ size = 'md', className }: Omit<AvatarProps, 'name'>) {
  return (
    <StyledView
      className={cn(
        'items-center justify-center rounded-full bg-muted',
        sizeMap[size],
        className
      )}
    >
      <User size={size === 'lg' ? 32 : size === 'md' ? 20 : 16} color="#64748B" />
    </StyledView>
  );
}
