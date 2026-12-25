import { describe, expect, it } from 'vitest';

import { canStart, claim, decide, isJourney, journeyConfig, start } from './journey';
import type { Journey, JourneyConfig } from './journey';

import { equip, playExpedition, simulateExpedition } from './index';
import type { Chapter, Combatant, Decision } from './index';

const START = 1_000_000;
const MAX = Number.MAX_SAFE_INTEGER;
const config: JourneyConfig = { maxConcurrent: 1 };
const attack: Decision = { actorId: 'member-a', action: 'attack', targetId: 'enemy-a' };
const skill: Decision = { actorId: 'member-a', action: 'skill', skillId: 'skill-a' };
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
  return { ...start(choice, 7, START), ...overrides };
}

describe('journeyConfig', () => {
  it('holds a limit of one journey and no duration', () => {
    expect(journeyConfig).toEqual({ maxConcurrent: 1 });
  });
});

describe('start', () => {
  it('records the choice, the seed and the time, with nothing decided and unclaimed', () => {
    expect(start(choice, 7, START)).toEqual({
      routeId: 'route-a',
      preparationId: 'preparation-a',
      loadout: [],
      seed: 7,
      startedAt: START,
      decisions: [],
      claimedAt: null,
    });
  });

  it('records what each member took', () => {
    const loadout = [{ memberId: 'member-a', skillIds: ['skill-a'], equipmentIds: ['item-b'] }];

    expect(start({ ...choice, loadout }, 7, START).loadout).toEqual(loadout);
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
    expect(() => start({ ...choice, loadout: loadout as [] }, 7, START)).toThrow('Invalid loadout');
  });

  it('keeps the choice of leaving unprepared', () => {
    expect(start({ ...choice, preparationId: null }, 7, START).preparationId).toBeNull();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0.5, MAX + 1])(
    'rejects the time %s',
    (now) => {
      expect(() => start(choice, 7, now)).toThrow('Invalid time');
    },
  );

  it('accepts any time up to the last safe integer', () => {
    expect(start(choice, 7, 0).startedAt).toBe(0);
    expect(start(choice, 7, MAX).startedAt).toBe(MAX);
  });

  it.each(['', 7])('rejects the route %j', (routeId) => {
    expect(() => start({ ...choice, routeId: routeId as string }, 7, START)).toThrow('Invalid route');
  });

  it('rejects an empty preparation', () => {
    expect(() => start({ ...choice, preparationId: '' }, 7, START)).toThrow('Invalid preparation');
  });

  it.each([-1, 1.5, 0x1_00_00_00_00, Number.NaN])('rejects the seed %s', (seed) => {
    expect(() => start(choice, seed, START)).toThrow('Invalid seed');
  });
});

describe('decide', () => {
  it('adds each decision after the ones before it and leaves the journey it was given', () => {
    const waiting = Object.freeze(journey());
    const decided = decide(decide(decide(waiting, 'auto'), attack), skill);

    expect(decided).toEqual({ ...waiting, decisions: ['auto', attack, skill] });
    expect(waiting.decisions).toEqual([]);
  });

  it('refuses a decision once the journey is claimed', () => {
    expect(() => decide(claim(journey(), START).journey, attack)).toThrow('Decided after the claim');
  });

  it.each([
    ['another word', 'defend'],
    ['null', null],
    ['an unknown action', { actorId: 'member-a', action: 'flee', targetId: 'enemy-a' }],
    ['an attack with no target', { actorId: 'member-a', action: 'attack' }],
    ['an attack with a skill', { actorId: 'member-a', action: 'attack', skillId: 'skill-a' }],
    ['a skill with no actor', { action: 'skill', skillId: 'skill-a' }],
    ['an empty target', { actorId: 'member-a', action: 'attack', targetId: '' }],
    ['a field added', { actorId: 'member-a', action: 'attack', targetId: 'enemy-a', damage: 99 }],
  ])('rejects a decision that is %s', (_label, decision) => {
    expect(() => decide(journey(), decision as Decision)).toThrow('Invalid decisions');
  });
});

describe('claim', () => {
  it('resolves at any time after setting out and records when', () => {
    expect(claim(journey(), START)).toEqual({ journey: journey({ claimedAt: START }), resolved: true });
    expect(claim(journey(), START + 1000)).toEqual({ journey: journey({ claimedAt: START + 1000 }), resolved: true });
  });

  it('never expires: a journey left for years resolves the same', () => {
    const years = START + 20 * 365 * 24 * 60 * 60 * 1000;

    expect(claim(journey(), years)).toEqual({ journey: journey({ claimedAt: years }), resolved: true });
    expect(claim(journey(), MAX).resolved).toBe(true);
  });

  it('records the departure as the time of a claim made on a clock that was set back', () => {
    const claimed = claim(journey(), START - 5000);

    expect(claimed).toEqual({ journey: journey({ claimedAt: START }), resolved: true });
    expect(isJourney(claimed.journey)).toBe(true);
  });

  it('keeps what was decided', () => {
    const decided = decide(journey(), attack);

    expect(claim(decided, START + 1000).journey.decisions).toEqual([attack]);
  });

  it('resolves only once, however often and whenever it is claimed again', () => {
    const first = claim(journey(), START + 1500);
    const again = [START + 1500, START + 9000, START - 9000].map((now) => claim(first.journey, now));

    expect(first.resolved).toBe(true);
    expect(again).toEqual(again.map(() => ({ journey: first.journey, resolved: false })));
    expect(again[0].journey).toBe(first.journey);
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

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY, -1, 0.5, MAX + 1])(
    'rejects the time %s, claimed or not',
    (now) => {
      expect(() => claim(journey(), now)).toThrow('Invalid time');
      expect(() => claim(journey({ claimedAt: START + 1000 }), now)).toThrow('Invalid time');
    },
  );
});

describe('canStart', () => {
  const two: JourneyConfig = { ...config, maxConcurrent: 2 };

  it('allows the first journey', () => {
    expect(canStart([], config)).toBe(true);
  });

  it('refuses another while one is under way and not claimed', () => {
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
  const { decisions: _decisions, ...withoutDecisions } = journey();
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
    ['a fractional start', journey({ startedAt: START + 0.5 }), 'Invalid time'],
    ['a negative start', journey({ startedAt: -1 }), 'Invalid time'],
    ['no decisions', withoutDecisions, 'Invalid decisions'],
    ['text decisions', { ...journey(), decisions: 'auto' }, 'Invalid decisions'],
    ['a decision that is not one', { ...journey(), decisions: ['auto', 'defend'] }, 'Invalid decisions'],
    [
      'a decision with a field added',
      { ...journey(), decisions: [{ ...(attack as object), damage: 99 }] },
      'Invalid decisions',
    ],
    ['no claim field', withoutClaim, 'Invalid time'],
    ['a text claim', { ...journey(), claimedAt: String(START + 1000) }, 'Invalid time'],
    ['an infinite claim', journey({ claimedAt: Number.POSITIVE_INFINITY }), 'Invalid time'],
    ['a claim before setting out', journey({ claimedAt: START - 1 }), 'Claimed before setting out'],
  ];

  it.each(malformed)('with %s is not a journey', (_label, value) => {
    expect(isJourney(value)).toBe(false);
  });

  it.each(malformed)('with %s is rejected by claim, decide and canStart', (_label, value, message) => {
    const record = value as Journey;

    expect(() => claim(record, START + 5000)).toThrow(message);
    expect(() => decide(record, 'auto')).toThrow(message);
    expect(() => canStart([record], config)).toThrow(message);
  });

  it('is told apart from a well-formed one, claimed or not', () => {
    expect(isJourney(journey())).toBe(true);
    expect(isJourney(journey({ preparationId: null }))).toBe(true);
    expect(isJourney(journey({ claimedAt: START + 1000 }))).toBe(true);
    expect(isJourney(journey({ claimedAt: START }))).toBe(true);
    expect(isJourney(journey({ decisions: ['auto', attack, skill] }))).toBe(true);
    expect(isJourney(JSON.parse(JSON.stringify(journey())))).toBe(true);
  });
});

describe('resolving a stored journey', () => {
  it.each([1, 7, 42, 0xff_ff_ff_ff])('gives the result of an immediate expedition with seed %s', (seed) => {
    const immediate = simulateExpedition({ chapter, party, ...choice, seed });
    // Closing and reopening the game leaves nothing but the stored text.
    const stored = JSON.stringify(start(choice, seed, START));
    const reopened = JSON.parse(stored) as Journey;
    const { journey: claimed, resolved } = claim(reopened, START + 86_400_000);
    const { routeId, preparationId } = claimed;

    expect(resolved).toBe(true);
    expect(simulateExpedition({ chapter, party, routeId, preparationId, seed: claimed.seed })).toEqual(immediate);
  });

  it('gives the result of the party as it set out, with what it took', () => {
    const equipment = [{ id: 'item-a', bonus: { attack: 50 } }];
    const loadout = [{ memberId: 'member-a', skillIds: [], equipmentIds: ['item-a'] }];
    const reopened = JSON.parse(JSON.stringify(start({ ...choice, loadout }, 7, START))) as Journey;
    const { journey: claimed } = claim(reopened, START + 86_400_000);
    const input = { chapter, equipment, routeId: claimed.routeId, preparationId: claimed.preparationId, seed: 7 };
    const equipped = simulateExpedition({ ...input, party: equip(party, claimed.loadout) });

    expect(claimed.loadout).toEqual(loadout);
    expect(equipped).toEqual(simulateExpedition({ ...input, party: equip(party, loadout) }));
    // With nothing taken the same seed tells another fight.
    expect(equipped.events).not.toEqual(simulateExpedition({ ...input, party }).events);
  });

  it('gives the battle that the player steered, from the stored decisions alone', () => {
    const input = { chapter, party, ...choice, seed: 7 };
    const steered = decide(decide(start(choice, 7, START), attack), 'auto');
    const reopened = JSON.parse(JSON.stringify(steered)) as Journey;
    const { journey: claimed } = claim(reopened, START + 86_400_000);

    expect(playExpedition(input, claimed.decisions, false)).toEqual(playExpedition(input, [attack, 'auto'], false));
    expect(playExpedition(input, claimed.decisions, true).result).not.toBeNull();
  });

  it('survives storage unchanged, claimed or not, with what was decided', () => {
    const claimed = claim(decide(journey(), attack), START + 1000).journey;

    expect(JSON.parse(JSON.stringify(journey()))).toEqual(journey());
    expect(JSON.parse(JSON.stringify(claimed))).toEqual(claimed);
  });
});
