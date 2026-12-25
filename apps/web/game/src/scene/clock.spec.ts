import { describe, expect, it } from 'vitest';

import { claim, start } from '../expedition/journey';

import { clockTime } from './clock';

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

      expect(claim(journey, clockTime(reading)).resolved).toBe(true);
    }
  });
});
