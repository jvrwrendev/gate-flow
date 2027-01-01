import * as React from 'react';
import { Modal, Pressable } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  addDays,
  addMonths,
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  format,
  isSameDay,
  isSameMonth,
  isValid,
  parse,
  startOfMonth,
  startOfWeek,
  subMonths,
} from 'date-fns';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight, X } from 'lucide-react-native';
import { StyledPressable, StyledScrollView, StyledText, StyledView } from './core';
import { Button } from './button';
import { cn } from '@/src/lib/utils';

const FIELD_FORMAT = "yyyy-MM-dd'T'HH:mm";
const DISPLAY_FORMAT = "MMM d, yyyy '•' h:mm a";
const SUMMARY_FORMAT = "EEE, MMM d, yyyy '•' h:mm a";
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

interface DateTimeFieldProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  modalTitle?: string;
  invalid?: boolean;
}

function parseFieldValue(value?: string): Date | null {
  if (!value) return null;
  const parsed = parse(value, FIELD_FORMAT, new Date());
  return isValid(parsed) ? parsed : null;
}

export function DateTimeField({
  value,
  onChange,
  placeholder = 'Select date and time',
  modalTitle = 'Select date & time',
  invalid = false,
}: DateTimeFieldProps) {
  const insets = useSafeAreaInsets();
  const [open, setOpen] = React.useState(false);
  const [draftDate, setDraftDate] = React.useState<Date>(() => parseFieldValue(value) ?? new Date());
  const [viewMonth, setViewMonth] = React.useState<Date>(() =>
    startOfMonth(parseFieldValue(value) ?? new Date())
  );

  const selectedDate = parseFieldValue(value);

  const calendarDays = React.useMemo(() => {
    const gridStart = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 0 });
    return eachDayOfInterval({ start: gridStart, end: addDays(gridStart, 41) });
  }, [viewMonth]);

  const openPicker = () => {
    const base = selectedDate ?? new Date();
    setDraftDate(base);
    setViewMonth(startOfMonth(base));
    setOpen(true);
  };

  const closePicker = () => setOpen(false);

  const applyPicker = () => {
    onChange(format(draftDate, FIELD_FORMAT));
    setOpen(false);
  };

  const selectDay = (day: Date) => {
    setDraftDate((previous) =>
      new Date(
        day.getFullYear(),
        day.getMonth(),
        day.getDate(),
        previous.getHours(),
        previous.getMinutes()
      )
    );
  };

  const changeHour = (delta: number) => {
    setDraftDate((previous) => {
      const next = new Date(previous);
      next.setHours((next.getHours() + delta + 24) % 24);
      return next;
    });
  };

  const changeMinute = (delta: number) => {
    setDraftDate((previous) => {
      const next = new Date(previous);
      const snapped = Math.round(next.getMinutes() / 5) * 5;
      next.setMinutes((snapped + delta * 5 + 60) % 60);
      return next;
    });
  };

  const togglePeriod = () => {
    setDraftDate((previous) => {
      const next = new Date(previous);
      next.setHours((next.getHours() + 12) % 24);
      return next;
    });
  };

  const isPm = draftDate.getHours() >= 12;

  return (
    <>
      <StyledPressable
        onPress={openPicker}
        className={cn(
          'min-h-14 flex-row items-center justify-between rounded-xl border bg-background px-4 py-3',
          invalid ? 'border-destructive' : 'border-input'
        )}
        accessibilityRole="button"
        accessibilityLabel={modalTitle}
      >
        <StyledView className="flex-1 flex-row items-center gap-2.5">
          <Calendar size={18} color="#64748B" />
          <StyledText
            className={cn(
              'flex-1 text-[15px]',
              selectedDate ? 'text-foreground' : 'text-muted-foreground'
            )}
            numberOfLines={1}
          >
            {selectedDate ? format(selectedDate, DISPLAY_FORMAT) : placeholder}
          </StyledText>
        </StyledView>
        <ChevronDown size={20} color="#475569" />
      </StyledPressable>

      <Modal visible={open} transparent animationType="slide" onRequestClose={closePicker}>
        <StyledView className="flex-1 justify-end bg-black/40">
          <Pressable
            style={{ flex: 1 }}
            onPress={closePicker}
            accessibilityLabel="Close date and time picker"
          />
          <StyledView
            className="max-h-[92%] rounded-t-3xl border-t border-border bg-background px-5 pt-4"
            style={{ paddingBottom: Math.max(insets.bottom, 16) + 4 }}
          >
            <StyledScrollView showsVerticalScrollIndicator={false}>
              <StyledView className="flex-row items-center justify-between">
                <StyledText className="flex-1 pr-3 text-lg font-semibold text-foreground">
                  {modalTitle}
                </StyledText>
                <StyledPressable
                  onPress={closePicker}
                  accessibilityRole="button"
                  accessibilityLabel="Close date and time picker"
                  hitSlop={8}
                  className="h-10 w-10 items-center justify-center rounded-full bg-slate-100 active:bg-slate-200"
                >
                  <X size={20} color="#334155" />
                </StyledPressable>
              </StyledView>

              <StyledView className="mt-4 flex-row items-center justify-between rounded-xl border border-border bg-slate-50 px-2 py-1.5">
                <StyledPressable
                  onPress={() => setViewMonth((month) => startOfMonth(subMonths(month, 1)))}
                  accessibilityRole="button"
                  accessibilityLabel="Previous month"
                  hitSlop={6}
                  className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-200"
                >
                  <ChevronLeft size={20} color="#0B2348" />
                </StyledPressable>
                <StyledText className="text-base font-semibold text-foreground">
                  {format(viewMonth, 'MMMM yyyy')}
                </StyledText>
                <StyledPressable
                  onPress={() => setViewMonth((month) => startOfMonth(addMonths(month, 1)))}
                  accessibilityRole="button"
                  accessibilityLabel="Next month"
                  hitSlop={6}
                  className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-200"
                >
                  <ChevronRight size={20} color="#0B2348" />
                </StyledPressable>
              </StyledView>

              <StyledView className="mt-3 flex-row">
                {WEEKDAYS.map((weekday) => (
                  <StyledText
                    key={weekday}
                    className="flex-1 text-center text-[12px] font-semibold text-muted-foreground"
                  >
                    {weekday}
                  </StyledText>
                ))}
              </StyledView>

              <StyledView className="mt-1 flex-row flex-wrap">
                {calendarDays.map((day) => {
                  const selected = isSameDay(day, draftDate);
                  const today = isSameDay(day, new Date());
                  const inMonth = isSameMonth(day, viewMonth);
                  return (
                    <StyledPressable
                      key={day.toISOString()}
                      onPress={() => selectDay(day)}
                      accessibilityRole="button"
                      accessibilityLabel={format(day, 'MMMM d, yyyy')}
                      style={{ width: '14.2857%', paddingVertical: 3, alignItems: 'center' }}
                    >
                      <StyledView
                        className={cn(
                          'h-9 w-9 items-center justify-center rounded-full border',
                          selected
                            ? 'border-primary bg-primary'
                            : today
                              ? 'border-primary/40 bg-accent'
                              : 'border-transparent'
                        )}
                      >
                        <StyledText
                          className={cn(
                            'text-sm',
                            selected
                              ? 'font-semibold text-primary-foreground'
                              : today
                                ? 'font-semibold text-primary'
                                : inMonth
                                  ? 'text-foreground'
                                  : 'text-muted-foreground'
                          )}
                        >
                          {format(day, 'd')}
                        </StyledText>
                      </StyledView>
                    </StyledPressable>
                  );
                })}
              </StyledView>

              <StyledView className="mt-3 rounded-2xl border border-border bg-slate-50 p-3.5">
                <StyledText className="text-sm font-semibold text-foreground">Time</StyledText>
                <StyledView className="mt-2.5 flex-row gap-3">
                  <TimeStepper
                    label="Hour"
                    value={format(draftDate, 'hh')}
                    onDecrease={() => changeHour(-1)}
                    onIncrease={() => changeHour(1)}
                  />
                  <TimeStepper
                    label="Minute"
                    value={format(draftDate, 'mm')}
                    onDecrease={() => changeMinute(-1)}
                    onIncrease={() => changeMinute(1)}
                  />
                </StyledView>
                <StyledView className="mt-3 flex-row rounded-xl border border-border bg-white p-1">
                  <StyledPressable
                    onPress={() => {
                      if (isPm) togglePeriod();
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: !isPm }}
                    className={cn(
                      'flex-1 items-center justify-center rounded-lg py-2',
                      !isPm && 'bg-primary'
                    )}
                  >
                    <StyledText
                      className={cn(
                        'text-sm font-semibold',
                        !isPm ? 'text-primary-foreground' : 'text-muted-foreground'
                      )}
                    >
                      AM
                    </StyledText>
                  </StyledPressable>
                  <StyledPressable
                    onPress={() => {
                      if (!isPm) togglePeriod();
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: isPm }}
                    className={cn(
                      'flex-1 items-center justify-center rounded-lg py-2',
                      isPm && 'bg-primary'
                    )}
                  >
                    <StyledText
                      className={cn(
                        'text-sm font-semibold',
                        isPm ? 'text-primary-foreground' : 'text-muted-foreground'
                      )}
                    >
                      PM
                    </StyledText>
                  </StyledPressable>
                </StyledView>
              </StyledView>

              <StyledView className="mt-4 rounded-xl bg-accent px-3.5 py-2.5">
                <StyledText className="text-center text-sm font-medium text-accent-foreground">
                  {format(draftDate, SUMMARY_FORMAT)}
                </StyledText>
              </StyledView>

              <StyledView className="mt-4 flex-row gap-3">
                <Button variant="outline" className="flex-1" onPress={closePicker}>
                  Cancel
                </Button>
                <Button className="flex-1" onPress={applyPicker}>
                  Apply
                </Button>
              </StyledView>
            </StyledScrollView>
          </StyledView>
        </StyledView>
      </Modal>
    </>
  );
}

function TimeStepper({
  label,
  value,
  onDecrease,
  onIncrease,
}: {
  label: string;
  value: string;
  onDecrease: () => void;
  onIncrease: () => void;
}) {
  return (
    <StyledView className="flex-1 rounded-xl border border-border bg-white px-2 py-2">
      <StyledText className="text-center text-[11px] font-semibold uppercase tracking-[1px] text-muted-foreground">
        {label}
      </StyledText>
      <StyledView className="mt-1 flex-row items-center justify-between">
        <StyledPressable
          onPress={onDecrease}
          accessibilityRole="button"
          accessibilityLabel={`Decrease ${label.toLowerCase()}`}
          hitSlop={4}
          className="h-8 w-8 items-center justify-center rounded-full bg-slate-100 active:bg-slate-200"
        >
          <StyledText className="text-lg font-semibold text-navy">−</StyledText>
        </StyledPressable>
        <StyledText className="text-xl font-semibold text-foreground">{value}</StyledText>
        <StyledPressable
          onPress={onIncrease}
          accessibilityRole="button"
          accessibilityLabel={`Increase ${label.toLowerCase()}`}
          hitSlop={4}
          className="h-8 w-8 items-center justify-center rounded-full bg-slate-100 active:bg-slate-200"
        >
          <StyledText className="text-lg font-semibold text-navy">+</StyledText>
        </StyledPressable>
      </StyledView>
    </StyledView>
  );
}
