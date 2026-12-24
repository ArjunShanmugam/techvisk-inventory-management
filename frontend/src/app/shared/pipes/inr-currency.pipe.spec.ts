import { InrCurrencyPipe, formatInr } from './inr-currency.pipe';

describe('InrCurrencyPipe', () => {
  const pipe = new InrCurrencyPipe();

  it('formats amounts in en-IN INR without converting values', () => {
    expect(pipe.transform(123456.78)).toBe('₹1,23,456.78');
    expect(pipe.transform(499)).toBe('₹499.00');
    expect(pipe.transform('2500.5')).toBe('₹2,500.50');
  });

  it('supports 0 fraction digits when requested', () => {
    expect(pipe.transform(123456, 0)).toBe('₹1,23,456');
    expect(formatInr(null, 0)).toBe('₹0');
  });

  it('handles empty and invalid inputs safely', () => {
    expect(pipe.transform(null)).toBe('₹0.00');
    expect(pipe.transform(undefined)).toBe('₹0.00');
    expect(pipe.transform('not-a-number')).toBe('₹0.00');
  });
});
