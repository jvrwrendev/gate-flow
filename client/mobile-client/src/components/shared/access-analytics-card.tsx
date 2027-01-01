import { useMemo } from 'react';
import { format, startOfDay, subDays } from 'date-fns';
import Svg, { Circle, Line, Path, Text as SvgText } from 'react-native-svg';
import { StyledView, StyledText } from '@/src/components/ui/core';
import { Card } from '@/src/components/ui/card';
import type { AccessLog } from '@/src/types';

const DAYS = 7;
const CHART_WIDTH = 340;
const CHART_HEIGHT = 190;
const PADDING = { top: 12, right: 14, bottom: 28, left: 26 };
const ENTRY_COLOR = '#087FE8';
const EXIT_COLOR = '#003B80';

type DayPoint = {
  key: string;
  label: string;
  entry: number;
  exit: number;
};

function buildSeries(logs: AccessLog[]): DayPoint[] {
  const today = startOfDay(new Date());
  const days = Array.from({ length: DAYS }, (_, index) => subDays(today, DAYS - 1 - index));
  const points = new Map<string, DayPoint>(
    days.map((day) => {
      const key = format(day, 'yyyy-MM-dd');
      return [key, { key, label: format(day, 'EEE'), entry: 0, exit: 0 }];
    })
  );

  for (const log of logs) {
    const timestamp = new Date(log.timestamp);
    if (Number.isNaN(timestamp.getTime())) continue;
    const bucket = points.get(format(timestamp, 'yyyy-MM-dd'));
    if (!bucket) continue;
    if (log.direction === 'ENTRY') bucket.entry += 1;
    else if (log.direction === 'EXIT') bucket.exit += 1;
  }

  return [...points.values()];
}

function linePath(points: Array<{ x: number; y: number }>) {
  return points
    .map((point, index) => `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`)
    .join(' ');
}

export function AccessAnalyticsCard({ logs }: { logs: AccessLog[] }) {
  const series = useMemo(() => buildSeries(logs), [logs]);
  const totalEntries = series.reduce((sum, day) => sum + day.entry, 0);
  const totalExits = series.reduce((sum, day) => sum + day.exit, 0);

  const plotWidth = CHART_WIDTH - PADDING.left - PADDING.right;
  const plotHeight = CHART_HEIGHT - PADDING.top - PADDING.bottom;
  const bottomY = PADDING.top + plotHeight;

  const maxValue = Math.max(0, ...series.flatMap((day) => [day.entry, day.exit]));
  const yMax = Math.max(4, Math.ceil(maxValue / 4) * 4);

  const toX = (index: number) =>
    PADDING.left + (index / Math.max(1, series.length - 1)) * plotWidth;
  const toY = (value: number) => PADDING.top + plotHeight - (value / yMax) * plotHeight;

  const entryPoints = series.map((day, index) => ({ x: toX(index), y: toY(day.entry) }));
  const exitPoints = series.map((day, index) => ({ x: toX(index), y: toY(day.exit) }));
  const entryLine = linePath(entryPoints);
  const exitLine = linePath(exitPoints);
  const entryArea = entryPoints.length
    ? `${entryLine} L ${entryPoints[entryPoints.length - 1].x.toFixed(1)} ${bottomY.toFixed(1)} L ${entryPoints[0].x.toFixed(1)} ${bottomY.toFixed(1)} Z`
    : '';

  return (
    <Card elevated className="gap-4 p-4">
      <StyledView className="flex-row items-center justify-between gap-4">
        <LegendStat color={ENTRY_COLOR} label="Entries" value={totalEntries} />
        <StyledView className="h-8 w-px bg-border" />
        <LegendStat color={EXIT_COLOR} label="Exits" value={totalExits} />
        <StyledView className="flex-1 items-end">
          <StyledText className="text-[11px] font-semibold uppercase tracking-[1px] text-muted-foreground">
            Last {DAYS} days
          </StyledText>
        </StyledView>
      </StyledView>

      <Svg width="100%" height={CHART_HEIGHT} viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}>
        {[0, 1, 2, 3, 4].map((step) => {
          const y = PADDING.top + (plotHeight / 4) * step;
          return (
            <Line
              key={`grid-${step}`}
              x1={PADDING.left}
              x2={CHART_WIDTH - PADDING.right}
              y1={y}
              y2={y}
              stroke="#E2E8F0"
              strokeWidth={1}
            />
          );
        })}

        {[0, 2, 4].map((step) => {
          const value = yMax - (yMax / 4) * step;
          const y = PADDING.top + (plotHeight / 4) * step;
          return (
            <SvgText
              key={`y-${step}`}
              x={PADDING.left - 7}
              y={y + 3}
              fontSize={9}
              fill="#94A3B8"
              textAnchor="end"
            >
              {value}
            </SvgText>
          );
        })}

        {series.map((day, index) => (
          <SvgText
            key={`x-${day.key}`}
            x={toX(index)}
            y={bottomY + 17}
            fontSize={10}
            fill="#64748B"
            textAnchor="middle"
          >
            {day.label}
          </SvgText>
        ))}

        {maxValue > 0 ? <Path d={entryArea} fill={ENTRY_COLOR} fillOpacity={0.08} /> : null}
        <Path
          d={entryLine}
          fill="none"
          stroke={ENTRY_COLOR}
          strokeWidth={2.5}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Path
          d={exitLine}
          fill="none"
          stroke={EXIT_COLOR}
          strokeWidth={2.25}
          strokeLinecap="round"
          strokeLinejoin="round"
        />

        {exitPoints.map((point, index) => (
          <Circle
            key={`exit-dot-${index}`}
            cx={point.x}
            cy={point.y}
            r={3}
            fill="#FFFFFF"
            stroke={EXIT_COLOR}
            strokeWidth={2}
          />
        ))}
        {entryPoints.map((point, index) => (
          <Circle
            key={`entry-dot-${index}`}
            cx={point.x}
            cy={point.y}
            r={3}
            fill="#FFFFFF"
            stroke={ENTRY_COLOR}
            strokeWidth={2}
          />
        ))}
      </Svg>

      {totalEntries + totalExits === 0 ? (
        <StyledText className="-mt-2 text-center text-[13px] text-muted-foreground">
          No gate traffic recorded in the last {DAYS} days.
        </StyledText>
      ) : null}
    </Card>
  );
}

function LegendStat({
  color,
  label,
  value,
}: {
  color: string;
  label: string;
  value: number;
}) {
  return (
    <StyledView className="flex-row items-center gap-2.5">
      <StyledView className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      <StyledView>
        <StyledText className="text-[12px] font-medium text-muted-foreground">{label}</StyledText>
        <StyledText className="text-xl font-semibold leading-6 text-foreground">{value}</StyledText>
      </StyledView>
    </StyledView>
  );
}
