import { describe, expect, it } from 'vitest';

import { canStart, claim, journeyConfig, progress, start } from './journey';
import type { Journey, JourneyConfig } from './journey';

import { simulateExpedition } from './index';
import type { Chapter, Combatant } from './index';

const START = 1_000_000;
const config: JourneyConfig = { durationMs: 1000, maxConcurrent: 1 };
const choice = { routeId: 'route-a', preparationId: 'preparation-a' };

const party: readonly Combatant[] = [
  { id: 'member-a', figureId: 'figure-a', maxHealth: 30, attack: 8, defense: 2, speed: 5 },
];

const chapter: Chapter = {
  id: 'chapter-a',
  routes: [
    {
      id: 'route-a',
      encounterIds: ['encounter-a'],
      danger: 1.2,
      ambushChance: 0.5,
      reward: { itemId: 'item-a', clueId: 'clue-a' },
    },
  ],
  preparations: [{ id: 'preparation-a', bonus: { defense: 1 } }],
  encounters: [
    {
      id: 'encounter-a',
      enemies: [{ id: 'enemy-a', figureId: 'figure-b', maxHealth: 28, attack: 7, defense: 1, speed: 4 }],
    },
  ],
};

function journey(overrides: Partial<Journey> = {}): Journey {
  return { ...start(choice, 7, START, config), ...overrides };
}

describe('journeyConfig', () => {
  it('holds a usable duration and a limit of one journey', () => {
    expect(journeyConfig.durationMs).toBeGreaterThan(0);
    expect(Number.isFinite(journeyConfig.durationMs)).toBe(true);
    expect(journeyConfig.maxConcurrent).toBe(1);
  });
});

describe('start', () => {
  it('records the choice, the seed, the time and the configured duration, unclaimed', () => {
    expect(start(choice, 7, START, config)).toEqual({
      routeId: 'route-a',
      preparationId: 'preparation-a',
      seed: 7,
      startedAt: START,
      durationMs: 1000,
      claimedAt: null,
    });
  });

  it('keeps the choice of leaving unprepared', () => {
    expect(start({ routeId: 'route-a', preparationId: null }, 7, START, config).preparationId).toBeNull();
  });

  it('takes the duration from the default configuration', () => {
    expect(start(choice, 7, START).durationMs).toBe(journeyConfig.durationMs);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('rejects the time %s', (now) => {
    expect(() => start(choice, 7, now, config)).toThrow('Invalid time');
  });

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects the duration %s', (durationMs) => {
    expect(() => start(choice, 7, START, { ...config, durationMs })).toThrow('Invalid duration');
  });

  it.each([-1, 1.5, 0x1_00_00_00_00, Number.NaN])('rejects the seed %s', (seed) => {
    expect(() => start(choice, seed, START, config)).toThrow('Invalid seed');
  });
});

describe('progress', () => {
  it.each([
    { elapsed: 0, remainingMs: 1000, fraction: 0, done: false },
    { elapsed: 250, remainingMs: 750, fraction: 0.25, done: false },
    { elapsed: 999, remainingMs: 1, fraction: 0.999, done: false },
    { elapsed: 1000, remainingMs: 0, fraction: 1, done: true },
    { elapsed: 5000, remainingMs: 0, fraction: 1, done: true },
  ])('after $elapsed ms', ({ elapsed, ...expected }) => {
    expect(progress(journey(), START + elapsed)).toEqual(expected);
  });

  it('clamps to zero when the clock moved back before the start', () => {
    expect(progress(journey(), START - 5000)).toEqual({ remainingMs: 1000, fraction: 0, done: false });
  });

  it('completes when the clock moved forward', () => {
    expect(progress(journey(), START + 365 * 24 * 60 * 60 * 1000).done).toBe(true);
  });

  it('stays finite at the extremes of the clock', () => {
    const early = progress(journey({ startedAt: Number.MAX_VALUE }), -Number.MAX_VALUE);
    const late = progress(journey({ startedAt: -Number.MAX_VALUE }), Number.MAX_VALUE);

    expect(early).toEqual({ remainingMs: 1000, fraction: 0, done: false });
    expect(late).toEqual({ remainingMs: 0, fraction: 1, done: true });
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('rejects the time %s', (now) => {
    expect(() => progress(journey(), now)).toThrow('Invalid time');
  });

  it.each([
    { field: 'startedAt', value: Number.NaN, message: 'Invalid time' },
    { field: 'claimedAt', value: Number.POSITIVE_INFINITY, message: 'Invalid time' },
    { field: 'durationMs', value: 0, message: 'Invalid duration' },
    { field: 'durationMs', value: -1000, message: 'Invalid duration' },
    { field: 'durationMs', value: Number.NaN, message: 'Invalid duration' },
  ])('rejects a journey whose $field is $value', ({ field, value, message }) => {
    expect(() => progress(journey({ [field]: value }), START)).toThrow(message);
  });
});

describe('claim', () => {
  it('refuses before the duration has elapsed and leaves the journey as it was', () => {
    const waiting = journey();

    expect(claim(waiting, START + 999)).toEqual({ journey: waiting, resolved: false });
  });

  it('refuses while the clock is behind the start', () => {
    const waiting = journey();

    expect(claim(waiting, START - 1)).toEqual({ journey: waiting, resolved: false });
  });

  it('resolves once the duration has elapsed and records when', () => {
    const claimed = claim(journey(), START + 1000);

    expect(claimed).toEqual({ journey: journey({ claimedAt: START + 1000 }), resolved: true });
  });

  it('resolves only once, however often and whenever it is claimed again', () => {
    const first = claim(journey(), START + 1500);
    const again = [START + 1500, START + 9000, START - 9000].map((now) => claim(first.journey, now));

    expect(first.resolved).toBe(true);
    expect(again).toEqual(again.map(() => ({ journey: first.journey, resolved: false })));
  });

  it('does not change the journey it was given', () => {
    const waiting = Object.freeze(journey());

    claim(waiting, START + 1000);

    expect(waiting.claimedAt).toBeNull();
  });

  it('rejects a time that is not finite, claimed or not', () => {
    expect(() => claim(journey(), Number.NaN)).toThrow('Invalid time');
    expect(() => claim(journey({ claimedAt: START + 1000 }), Number.NaN)).toThrow('Invalid time');
  });
});

describe('canStart', () => {
  const two: JourneyConfig = { ...config, maxConcurrent: 2 };

  it('allows the first journey', () => {
    expect(canStart([], config)).toBe(true);
  });

  it('refuses another while one is under way, or back and not claimed', () => {
    expect(canStart([journey()], config)).toBe(false);
  });

  it('frees the place once the journey is claimed', () => {
    expect(canStart([claim(journey(), START + 1000).journey], config)).toBe(true);
  });

  it('follows the configured limit', () => {
    expect(canStart([journey()], two)).toBe(true);
    expect(canStart([journey(), journey()], two)).toBe(false);
    expect(canStart([journey()], { ...config, maxConcurrent: 0 })).toBe(false);
  });

  it('uses the default configuration', () => {
    expect(canStart([])).toBe(true);
    expect(canStart([journey()])).toBe(false);
  });
});

describe('resolving a stored journey', () => {
  it.each([1, 7, 42, 0xff_ff_ff_ff])('gives the result of an immediate expedition with seed %s', (seed) => {
    const immediate = simulateExpedition({ chapter, party, ...choice, seed });
    // Closing and reopening the game leaves nothing but the stored text.
    const stored = JSON.stringify(start(choice, seed, START, config));
    const reopened = JSON.parse(stored) as Journey;
    const { journey: claimed, resolved } = claim(reopened, START + 86_400_000);
    const { routeId, preparationId } = claimed;

    expect(resolved).toBe(true);
    expect(simulateExpedition({ chapter, party, routeId, preparationId, seed: claimed.seed })).toEqual(immediate);
  });

  it('survives storage unchanged, claimed or not', () => {
    const claimed = claim(journey(), START + 1000).journey;

    expect(JSON.parse(JSON.stringify(journey()))).toEqual(journey());
    expect(JSON.parse(JSON.stringify(claimed))).toEqual(claimed);
  });
});
