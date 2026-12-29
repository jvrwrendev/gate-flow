import * as React from 'react';
import { Modal, ScrollView } from 'react-native';
import { StyledView, StyledText, StyledPressable } from './core';
import { Button } from './button';
import { cn } from '@/src/lib/utils';
import { ChevronDown, Check } from 'lucide-react-native';

interface SelectOption {
  label: string;
  value: string;
}

interface SelectProps {
  label?: string;
  placeholder?: string;
  value?: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
}

export function Select({
  label,
  placeholder = 'Select an option',
  value,
  options,
  onChange,
  error,
  disabled,
}: SelectProps) {
  const [open, setOpen] = React.useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <>
      {label ? (
        <StyledText className="mb-2 text-[15px] font-medium text-foreground">{label}</StyledText>
      ) : null}
      <StyledPressable
        onPress={() => !disabled && setOpen(true)}
        disabled={disabled}
        className={cn(
          'min-h-14 flex-row items-center justify-between rounded-xl border bg-background px-4 py-3',
          error ? 'border-destructive' : 'border-input',
          disabled && 'opacity-50'
        )}
        accessibilityRole="button"
        accessibilityLabel={label || placeholder}
      >
        <StyledText
          className={cn('flex-1 text-base', selected ? 'text-foreground' : 'text-muted-foreground')}
        >
          {selected?.label ?? placeholder}
        </StyledText>
        <ChevronDown size={20} color="#475569" />
      </StyledPressable>
      {error ? <StyledText className="mt-1.5 text-[13px] text-destructive">{error}</StyledText> : null}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <StyledPressable className="flex-1 bg-black/40" onPress={() => setOpen(false)} />
        <StyledView className="max-h-[70%] rounded-t-3xl border-t border-border bg-background px-5 pb-8 pt-4">
          <StyledView className="mb-4 flex-row items-center justify-between">
            <StyledView className="flex-1 pr-3">
              <StyledText className="text-lg font-semibold text-foreground">
                {label ?? 'Select an option'}
              </StyledText>
              <StyledText className="mt-0.5 text-sm text-muted-foreground">Choose one option</StyledText>
            </StyledView>
            <Button variant="ghost" size="sm" onPress={() => setOpen(false)}>
              Done
            </Button>
          </StyledView>
          <ScrollView showsVerticalScrollIndicator={false}>
            {options.map((option) => {
              const active = value === option.value;
              return (
                <StyledPressable
                  key={option.value}
                  onPress={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={cn(
                    'flex-row items-center justify-between rounded-xl px-4 py-4 mb-2 border',
                    active ? 'border-primary/30 bg-accent' : 'border-border bg-white'
                  )}
                >
                  <StyledText className={cn('text-base', active ? 'font-semibold text-foreground' : 'text-foreground')}>
                    {option.label}
                  </StyledText>
                  {active ? <Check size={20} color="#087FE8" /> : null}
                </StyledPressable>
              );
            })}
          </ScrollView>
        </StyledView>
      </Modal>
    </>
  );
}
