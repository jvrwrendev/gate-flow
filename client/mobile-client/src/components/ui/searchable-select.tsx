import * as React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Check, ChevronDown, Search, X } from 'lucide-react-native';
import {
  StyledPressable,
  StyledScrollView,
  StyledText,
  StyledTextInput,
  StyledView,
} from './core';
import { cn } from '@/src/lib/utils';

export interface SearchableSelectOption {
  label: string;
  value: string;
  description?: string;
  swatch?: string;
}

interface SearchableSelectProps {
  value?: string;
  options: readonly SearchableSelectOption[];
  onChange: (value: string) => void;
  placeholder?: string;
  modalTitle?: string;
  modalSubtitle?: string;
  searchPlaceholder?: string;
  emptyTitle?: string;
  emptyDescription?: string;
  disabled?: boolean;
  invalid?: boolean;
}

function normalizeSearchValue(value: string) {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function OptionSwatch({ color }: { color: string }) {
  return (
    <StyledView
      style={{ backgroundColor: color, borderColor: '#CBD5E1', borderWidth: 1 }}
      className="h-5 w-5 rounded-full"
    />
  );
}

export function SearchableSelect({
  value,
  options,
  onChange,
  placeholder = 'Select an option',
  modalTitle = 'Select an option',
  modalSubtitle = 'Choose one option',
  searchPlaceholder = 'Search options',
  emptyTitle = 'No results found',
  emptyDescription = 'Try a different search term.',
  disabled = false,
  invalid = false,
}: SearchableSelectProps) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const selected = options.find((option) => option.value === value);

  const filteredOptions = React.useMemo(() => {
    const normalizedQuery = normalizeSearchValue(query);
    if (!normalizedQuery) return options;
    return options.filter((option) => {
      const labelMatches = normalizeSearchValue(option.label).includes(normalizedQuery);
      const descriptionMatches = option.description
        ? normalizeSearchValue(option.description).includes(normalizedQuery)
        : false;
      return labelMatches || descriptionMatches;
    });
  }, [options, query]);

  const openSelect = () => {
    if (disabled) return;
    setQuery('');
    setOpen(true);
  };

  const closeSelect = () => {
    setOpen(false);
    setQuery('');
  };

  const selectOption = (option: SearchableSelectOption) => {
    onChange(option.value);
    closeSelect();
  };

  const selectedLabel = selected?.label ?? value ?? '';

  return (
    <>
      <StyledPressable
        onPress={openSelect}
        disabled={disabled}
        className={cn(
          'min-h-14 flex-row items-center justify-between rounded-xl border bg-background px-4 py-3',
          invalid ? 'border-destructive' : 'border-input',
          disabled && 'opacity-50'
        )}
        accessibilityRole="button"
        accessibilityLabel={selectedLabel || placeholder}
        accessibilityState={{ disabled }}
      >
        <StyledView className="flex-1 flex-row items-center gap-3">
          {selected?.swatch ? <OptionSwatch color={selected.swatch} /> : null}
          <StyledText
            className={cn(
              'flex-1 text-[15px]',
              selectedLabel ? 'text-foreground' : 'text-muted-foreground'
            )}
            numberOfLines={1}
          >
            {selectedLabel || placeholder}
          </StyledText>
        </StyledView>
        <ChevronDown size={20} color="#475569" />
      </StyledPressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={closeSelect}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <StyledView className="flex-1 justify-end bg-black/40">
            <Pressable style={{ flex: 1 }} onPress={closeSelect} accessibilityLabel="Close options" />
            <StyledView
              className="max-h-[85%] rounded-t-3xl border-t border-border bg-background px-5 pt-4"
              style={{ paddingBottom: Math.max(insets.bottom, 16) + 4 }}
            >
              <StyledView className="mb-4 flex-row items-start justify-between gap-3">
                <StyledView className="flex-1">
                  <StyledText className="text-lg font-semibold text-foreground">
                    {modalTitle}
                  </StyledText>
                  <StyledText className="mt-0.5 text-sm text-muted-foreground">
                    {modalSubtitle}
                  </StyledText>
                </StyledView>
                <StyledPressable
                  onPress={closeSelect}
                  accessibilityRole="button"
                  accessibilityLabel="Close"
                  hitSlop={8}
                  className="h-10 w-10 items-center justify-center rounded-full bg-muted"
                >
                  <X size={20} color="#334155" />
                </StyledPressable>
              </StyledView>

              <StyledView className="h-14 flex-row items-center rounded-xl border border-input bg-background px-3.5">
                <Search size={18} color="#64748B" />
                <StyledTextInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={searchPlaceholder}
                  placeholderTextColor="#64748B"
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  className="ml-2.5 flex-1 py-0 text-[15px] text-foreground"
                  accessibilityLabel={searchPlaceholder}
                />
                {query.length > 0 ? (
                  <StyledPressable
                    onPress={() => setQuery('')}
                    accessibilityRole="button"
                    accessibilityLabel="Clear search"
                    hitSlop={8}
                    className="h-8 w-8 items-center justify-center rounded-full"
                  >
                    <X size={18} color="#64748B" />
                  </StyledPressable>
                ) : null}
              </StyledView>

              <StyledScrollView
                className="mt-4"
                style={{ maxHeight: 380 }}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingBottom: 4 }}
              >
                {filteredOptions.length === 0 ? (
                  <StyledView className="items-center justify-center px-5 py-10">
                    <StyledView className="mb-3 h-12 w-12 items-center justify-center rounded-full bg-muted">
                      <Search size={22} color="#64748B" />
                    </StyledView>
                    <StyledText className="text-center text-base font-medium text-foreground">
                      {emptyTitle}
                    </StyledText>
                    <StyledText className="mt-1 text-center text-sm text-muted-foreground">
                      {query.trim()
                        ? `No options match "${query.trim()}". ${emptyDescription}`
                        : emptyDescription}
                    </StyledText>
                  </StyledView>
                ) : (
                  filteredOptions.map((option) => {
                    const active = value === option.value;
                    return (
                      <StyledPressable
                        key={option.value}
                        onPress={() => selectOption(option)}
                        accessibilityRole="button"
                        accessibilityLabel={option.label}
                        accessibilityState={{ selected: active }}
                        className={cn(
                          'mb-2 min-h-14 flex-row items-center justify-between rounded-xl border px-4 py-3',
                          active ? 'border-primary/30 bg-accent' : 'border-border bg-background'
                        )}
                      >
                        <StyledView className="flex-1 flex-row items-center gap-3">
                          {option.swatch ? <OptionSwatch color={option.swatch} /> : null}
                          <StyledView className="flex-1">
                            <StyledText
                              className={cn(
                                'text-[15px] text-foreground',
                                active && 'font-semibold'
                              )}
                            >
                              {option.label}
                            </StyledText>
                            {option.description ? (
                              <StyledText className="mt-0.5 text-[13px] text-muted-foreground">
                                {option.description}
                              </StyledText>
                            ) : null}
                          </StyledView>
                        </StyledView>
                        {active ? <Check size={20} color="#087FE8" /> : null}
                      </StyledPressable>
                    );
                  })
                )}
              </StyledScrollView>
            </StyledView>
          </StyledView>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}
