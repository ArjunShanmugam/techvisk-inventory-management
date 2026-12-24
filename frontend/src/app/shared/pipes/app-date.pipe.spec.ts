import { AppDatePipe, formatAppDate } from './app-date.pipe';

describe('AppDatePipe', () => {
  const pipe = new AppDatePipe();

  it('formats dates as "17 Dec, 19:50" in short mode', () => {
    const sample = new Date(2026, 11, 17, 19, 50, 12); // Dec 17 2026 19:50:12 local
    expect(pipe.transform(sample)).toBe('17 Dec, 19:50');
  });

  it('formats full timestamp with seconds in full mode', () => {
    const sample = new Date(2026, 11, 17, 19, 50, 12);
    expect(pipe.transform(sample, 'full')).toBe('17 Dec 2026, 19:50:12');
  });

  it('handles empty and invalid inputs safely', () => {
    expect(formatAppDate(null)).toBe('');
    expect(formatAppDate('')).toBe('');
    expect(formatAppDate('invalid-date')).toBe('invalid-date');
  });
});
