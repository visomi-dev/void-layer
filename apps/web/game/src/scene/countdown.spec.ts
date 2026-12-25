import { describe, expect, it } from 'vitest';

import { progress, start } from '../expedition/journey';

import { clockTime, formatRemaining, untilNextSecond } from './countdown';

describe('clock time', () => {
  it.each([
    [0, 0],
    [1_767_225_600_000, 1_767_225_600_000],
    [1_767_225_600_000.75, 1_767_225_600_000],
    [-1, 0],
    [-0.5, 0],
    [-86_400_000, 0],
    [Number.NaN, 0],
    [Number.POSITIVE_INFINITY, 0],
    [Number.NEGATIVE_INFINITY, 0],
    [Number.MAX_VALUE, 8_640_000_000_000_000],
  ])('reads %d as %d', (reading, time) => {
    expect(clockTime(reading)).toBe(time);
  });

  it('always hands the journey rules a time they accept', () => {
    for (const reading of [-1, 0.5, Number.NaN, Number.NEGATIVE_INFINITY, Number.MAX_VALUE]) {
      const journey = start({ routeId: 'route-a', preparationId: null, loadout: [] }, 7, clockTime(reading));

      expect(progress(journey, clockTime(reading)).done).toBe(false);
    }
  });
});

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
    // Back already: the wait is still checked once a second.
    [0, 1000],
  ])('waits from %i ms until the shown second changes: %i ms', (remainingMs, delay) => {
    expect(untilNextSecond(remainingMs)).toBe(delay);
  });
});
