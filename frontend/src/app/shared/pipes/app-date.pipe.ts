import { Pipe, PipeTransform } from '@angular/core';

const shortFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

const fullFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hourCycle: 'h23',
});

function partsMap(
  formatter: Intl.DateTimeFormat,
  date: Date,
): Record<string, string> {
  const map: Record<string, string> = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') {
      map[part.type] = part.value;
    }
  }
  return map;
}

/**
 * Formats a timestamp as "17 Dec, 19:50" (short) or "17 Dec 2026, 19:50:12" (full).
 */
export function formatAppDate(
  value: Date | string | number | null | undefined,
  mode: 'short' | 'full' = 'short',
): string {
  if (value === null || value === undefined || value === '') {
    return '';
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return String(value);
  }
  if (mode === 'full') {
    const p = partsMap(fullFormatter, date);
    return `${p['day']} ${p['month']} ${p['year']}, ${p['hour']}:${p['minute']}:${p['second']}`;
  }
  const p = partsMap(shortFormatter, date);
  return `${p['day']} ${p['month']}, ${p['hour']}:${p['minute']}`;
}

@Pipe({
  name: 'appDate',
  standalone: true,
})
export class AppDatePipe implements PipeTransform {
  transform(
    value: Date | string | number | null | undefined,
    mode: 'short' | 'full' = 'short',
  ): string {
    return formatAppDate(value, mode);
  }
}
