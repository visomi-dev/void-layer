import { describe, expect, it } from 'vitest';

import { formatRemaining, untilNextSecond } from './countdown';

describe('countdown', () => {
  it.each([
    [0, '00:00'],
    [1, '00:01'],
    [1000, '00:01'],
    [1001, '00:02'],
    [59_000, '00:59'],
    [60_000, '01:00'],
    [30 * 60_000, '30:00'],
    [3_599_000, '59:59'],
    [3_599_001, '1:00:00'],
    [3_600_000, '1:00:00'],
    [3_661_000, '1:01:01'],
    [36_000_000, '10:00:00'],
    [-5, '00:00'],
  ])('shows %i ms as %s', (remainingMs, text) => {
    expect(formatRemaining(remainingMs)).toBe(text);
  });

  it.each([
    [30 * 60_000, 1000],
    [1_799_250, 250],
    [1000, 1000],
    [1, 1],
  ])('waits from %i ms until the shown second changes: %i ms', (remainingMs, delay) => {
    expect(untilNextSecond(remainingMs)).toBe(delay);
  });
});
