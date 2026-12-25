import { describe, expect, it } from 'vitest';

import { canStart, claim, isJourney, journeyConfig, progress, start } from './journey';
import type { Journey, JourneyConfig } from './journey';

import { equip, simulateExpedition } from './index';
import type { Chapter, Combatant } from './index';

const START = 1_000_000;
const MAX = Number.MAX_SAFE_INTEGER;
const config: JourneyConfig = { durationMs: 1000, maxConcurrent: 1 };
const choice = { routeId: 'route-a', preparationId: 'preparation-a', loadout: [] };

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
      loadout: [],
      seed: 7,
      startedAt: START,
      durationMs: 1000,
      claimedAt: null,
    });
  });

  it('records what each member took', () => {
    const loadout = [{ memberId: 'member-a', skillIds: ['skill-a'], equipmentIds: ['item-b'] }];

    expect(start({ ...choice, loadout }, 7, START, config).loadout).toEqual(loadout);
  });

  it.each([
    ['none', undefined],
    ['one that is not a list', { 'member-a': [] }],
    ['a member over the limit', [{ memberId: 'member-a', skillIds: ['a', 'b', 'c'], equipmentIds: [] }]],
    ['a member with an extra field', [{ memberId: 'member-a', skillIds: [], equipmentIds: [], name: 'someone' }]],
    [
      'one skill given to two members',
      [
        { memberId: 'member-a', skillIds: ['a'], equipmentIds: [] },
        { memberId: 'member-b', skillIds: ['a'], equipmentIds: [] },
      ],
    ],
  ])('rejects a loadout that is %s', (_name, loadout) => {
    expect(() => start({ ...choice, loadout: loadout as [] }, 7, START, config)).toThrow('Invalid loadout');
  });

  it('keeps the choice of leaving unprepared', () => {
    expect(start({ ...choice, preparationId: null }, 7, START, config).preparationId).toBeNull();
  });

  it('takes the duration from the default configuration', () => {
    expect(start(choice, 7, START).durationMs).toBe(journeyConfig.durationMs);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0.5, MAX + 1])(
    'rejects the time %s',
    (now) => {
      expect(() => start(choice, 7, now, config)).toThrow('Invalid time');
    },
  );

  it.each([0, -1, 1.5, MAX + 1, Number.NaN, Number.POSITIVE_INFINITY])('rejects the duration %s', (durationMs) => {
    expect(() => start(choice, 7, START, { ...config, durationMs })).toThrow('Invalid duration');
  });

  it('accepts a journey that ends on the last safe integer and rejects one that ends past it', () => {
    expect(start(choice, 7, MAX - 1000, config).startedAt).toBe(MAX - 1000);
    expect(start(choice, 7, 0, { ...config, durationMs: MAX }).durationMs).toBe(MAX);
    expect(() => start(choice, 7, MAX - 999, config)).toThrow('Invalid duration');
    expect(() => start(choice, 7, 1, { ...config, durationMs: MAX })).toThrow('Invalid duration');
  });

  it.each(['', 7])('rejects the route %j', (routeId) => {
    expect(() => start({ ...choice, routeId: routeId as string }, 7, START, config)).toThrow('Invalid route');
  });

  it('rejects an empty preparation', () => {
    expect(() => start({ ...choice, preparationId: '' }, 7, START, config)).toThrow('Invalid preparation');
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
    const early = progress(journey({ startedAt: MAX - 1000 }), 0);
    const late = progress(journey({ startedAt: 0 }), MAX);

    expect(early).toEqual({ remainingMs: 1000, fraction: 0, done: false });
    expect(late).toEqual({ remainingMs: 0, fraction: 1, done: true });
  });

  it('does not round a huge journey into an early return', () => {
    const huge = { ...journey(), startedAt: 1, durationMs: 2 ** 53 + 4 };

    expect(() => progress(huge, 2 ** 53 + 4)).toThrow('Invalid duration');
    expect(() => claim(huge, 2 ** 53 + 4)).toThrow('Invalid duration');
    expect(() => progress(journey({ startedAt: 1, durationMs: MAX }), MAX)).toThrow('Invalid duration');
    expect(progress(journey({ startedAt: 1, durationMs: MAX - 1 }), MAX - 1)).toEqual({
      remainingMs: 1,
      fraction: (MAX - 2) / (MAX - 1),
      done: false,
    });
    expect(progress(journey({ startedAt: 1, durationMs: MAX - 1 }), MAX).done).toBe(true);
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0.5, MAX + 1])(
    'rejects the time %s',
    (now) => {
      expect(() => progress(journey(), now)).toThrow('Invalid time');
    },
  );

  it.each([
    { field: 'startedAt', value: -1, message: 'Invalid time' },
    { field: 'startedAt', value: START + 0.5, message: 'Invalid time' },
    { field: 'durationMs', value: 1.5, message: 'Invalid duration' },
    { field: 'durationMs', value: MAX, message: 'Invalid duration' },
    { field: 'claimedAt', value: START + 999, message: 'Claimed before the return' },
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
    const waiting = Object.freeze(journey());
    const before = { ...waiting };
    const refused = claim(waiting, START + 999);

    expect(refused).toEqual({ journey: before, resolved: false });
    expect(refused.journey).toBe(waiting);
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

  it('resolves a stale unclaimed snapshot again; only the returned record refuses', () => {
    const stale = Object.freeze(journey());
    const first = claim(stale, START + 1000);
    const fromStale = claim(stale, START + 2000);
    const fromReturned = claim(first.journey, START + 2000);

    expect(first.resolved).toBe(true);
    expect(fromStale).toEqual({ journey: journey({ claimedAt: START + 2000 }), resolved: true });
    expect(fromReturned).toEqual({ journey: first.journey, resolved: false });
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

  it.each([-1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])('rejects the limit %s', (maxConcurrent) => {
    expect(() => canStart([], { ...config, maxConcurrent })).toThrow('Invalid limit');
  });
});

describe('a malformed record', () => {
  const { claimedAt: _claimedAt, ...withoutClaim } = journey();
  const { seed: _seed, ...withoutSeed } = journey();
  const { loadout: _loadout, ...withoutLoadout } = journey();
  const taken = { memberId: 'member-a', skillIds: ['a'], equipmentIds: [] };

  const malformed: readonly (readonly [string, unknown, string])[] = [
    ['null', null, 'Invalid journey'],
    ['text', JSON.stringify(journey()), 'Invalid journey'],
    ['a numeric route', { ...journey(), routeId: 7 }, 'Invalid route'],
    ['an empty route', journey({ routeId: '' }), 'Invalid route'],
    ['a numeric preparation', { ...journey(), preparationId: 7 }, 'Invalid preparation'],
    ['an empty preparation', journey({ preparationId: '' }), 'Invalid preparation'],
    ['no loadout', withoutLoadout, 'Invalid loadout'],
    ['a text loadout', { ...journey(), loadout: '[]' }, 'Invalid loadout'],
    ['a loadout that lists a member twice', journey({ loadout: [taken, taken] }), 'Invalid loadout'],
    [
      'a loadout that gives one skill to two members',
      journey({ loadout: [taken, { ...taken, memberId: 'member-b' }] }),
      'Invalid loadout',
    ],
    [
      'a loadout that gives one item to two members',
      journey({
        loadout: [
          { memberId: 'member-a', skillIds: [], equipmentIds: ['b'] },
          { memberId: 'member-b', skillIds: [], equipmentIds: ['b'] },
        ],
      }),
      'Invalid loadout',
    ],
    ['a loadout with a repeated skill', journey({ loadout: [{ ...taken, skillIds: ['a', 'a'] }] }), 'Invalid loadout'],
    ['a fractional seed', journey({ seed: 1.5 }), 'Invalid seed'],
    ['a negative seed', journey({ seed: -1 }), 'Invalid seed'],
    ['a seed over 32 bits', journey({ seed: 0x1_00_00_00_00 }), 'Invalid seed'],
    ['a text seed', { ...journey(), seed: '7' }, 'Invalid seed'],
    ['no seed', withoutSeed, 'Invalid seed'],
    ['a text start', { ...journey(), startedAt: String(START) }, 'Invalid time'],
    ['a text duration', { ...journey(), durationMs: '1000' }, 'Invalid duration'],
    ['no claim field', withoutClaim, 'Invalid time'],
    ['a text claim', { ...journey(), claimedAt: String(START + 1000) }, 'Invalid time'],
    ['a claim before the return', journey({ claimedAt: START + 999 }), 'Claimed before the return'],
  ];

  it.each(malformed)('with %s is not a journey', (_label, value) => {
    expect(isJourney(value)).toBe(false);
  });

  it.each(malformed)('with %s is rejected by progress, claim and canStart', (_label, value, message) => {
    const record = value as Journey;

    expect(() => progress(record, START + 5000)).toThrow(message);
    expect(() => claim(record, START + 5000)).toThrow(message);
    expect(() => canStart([record], config)).toThrow(message);
  });

  it('is told apart from a well-formed one, claimed or not', () => {
    expect(isJourney(journey())).toBe(true);
    expect(isJourney(journey({ preparationId: null }))).toBe(true);
    expect(isJourney(journey({ claimedAt: START + 1000 }))).toBe(true);
    expect(isJourney(JSON.parse(JSON.stringify(journey())))).toBe(true);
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

  it('gives the result of the party as it set out, with what it took', () => {
    const equipment = [{ id: 'item-a', bonus: { attack: 50 } }];
    const loadout = [{ memberId: 'member-a', skillIds: [], equipmentIds: ['item-a'] }];
    const reopened = JSON.parse(JSON.stringify(start({ ...choice, loadout }, 7, START, config))) as Journey;
    const { journey: claimed } = claim(reopened, START + 86_400_000);
    const input = { chapter, equipment, routeId: claimed.routeId, preparationId: claimed.preparationId, seed: 7 };
    const equipped = simulateExpedition({ ...input, party: equip(party, claimed.loadout) });

    expect(claimed.loadout).toEqual(loadout);
    expect(equipped).toEqual(simulateExpedition({ ...input, party: equip(party, loadout) }));
    // With nothing taken the same seed tells another fight.
    expect(equipped.events).not.toEqual(simulateExpedition({ ...input, party }).events);
  });

  it('survives storage unchanged, claimed or not', () => {
    const claimed = claim(journey(), START + 1000).journey;

    expect(JSON.parse(JSON.stringify(journey()))).toEqual(journey());
    expect(JSON.parse(JSON.stringify(claimed))).toEqual(claimed);
  });
});
