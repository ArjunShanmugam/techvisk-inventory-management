import { Pipe, PipeTransform } from '@angular/core';

const inrFormatter2 = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrFormatter0 = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 0,
  maximumFractionDigits: 0,
});

/**
 * Formats a numeric value in en-IN INR currency without converting values.
 */
export function formatInr(
  value: number | string | null | undefined,
  fractionDigits: 0 | 2 = 2,
): string {
  if (value === null || value === undefined || value === '') {
    return fractionDigits === 0 ? '₹0' : '₹0.00';
  }
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) {
    return fractionDigits === 0 ? '₹0' : '₹0.00';
  }
  return (fractionDigits === 0 ? inrFormatter0 : inrFormatter2).format(num);
}

@Pipe({
  name: 'inrCurrency',
  standalone: true,
})
export class InrCurrencyPipe implements PipeTransform {
  transform(
    value: number | string | null | undefined,
    fractionDigits: 0 | 2 = 2,
  ): string {
    return formatInr(value, fractionDigits);
  }
}
