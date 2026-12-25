import { describe, expect, it } from 'vitest';

import { simulateExpedition } from './index';
import type { Chapter, Combatant, ExpeditionInput, ExpeditionResult } from './index';

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);

function combatant(id: string, maxHealth: number, attack: number, defense: number, speed: number): Combatant {
  return { id, figureId: id, maxHealth, attack, defense, speed };
}

const party = [combatant('traveller', 30, 8, 3, 5), combatant('bell-ringer', 24, 6, 2, 7)];

const chapter: Chapter = {
  id: 'synthetic-chapter',
  routes: [
    {
      id: 'low-road',
      encounterIds: ['wolves'],
      danger: 1,
      ambushChance: 0.5,
      reward: { itemId: 'worn-map', clueId: 'low-road-clue' },
    },
    {
      id: 'high-pass',
      encounterIds: ['wolves', 'warden'],
      danger: 1.4,
      ambushChance: 0.1,
      reward: { itemId: 'silver-bell', clueId: 'high-pass-clue' },
    },
    {
      id: 'stroll',
      encounterIds: ['rat'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'pebble', clueId: 'stroll-clue' },
    },
    {
      id: 'sure-ambush',
      encounterIds: ['rat'],
      danger: 1,
      ambushChance: 1,
      reward: { itemId: 'pebble', clueId: 'stroll-clue' },
    },
    {
      id: 'abyss',
      encounterIds: ['rat', 'colossus'],
      danger: 2,
      ambushChance: 0,
      reward: { itemId: 'crown', clueId: 'abyss-clue' },
    },
    {
      id: 'fair-abyss',
      encounterIds: ['colossus'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'crown', clueId: 'abyss-clue' },
    },
    {
      id: 'stalemate',
      encounterIds: ['wall'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'brick', clueId: 'stalemate-clue' },
    },
    {
      id: 'broken',
      encounterIds: ['missing-encounter'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'nothing', clueId: 'nothing' },
    },
  ],
  preparations: [
    { id: 'whetstone', bonus: { attack: 3 } },
    { id: 'padding', bonus: { maxHealth: 8, defense: 2 } },
  ],
  encounters: [
    { id: 'wolves', enemies: [combatant('wolf-a', 14, 6, 1, 6), combatant('wolf-b', 14, 6, 1, 6)] },
    { id: 'warden', enemies: [combatant('warden', 40, 9, 3, 4)] },
    { id: 'rat', enemies: [combatant('rat', 3, 1, 0, 1)] },
    { id: 'colossus', enemies: [combatant('colossus', 500, 60, 20, 9)] },
    // Nobody can hurt anybody for more than 1, so the round cap decides the fight.
    { id: 'wall', enemies: [combatant('wall', 1000, 1, 100, 1)] },
  ],
};

function input(routeId: string, preparationId: string | null, seed: number): ExpeditionInput {
  return { chapter, routeId, preparationId, party, seed };
}

function winRate(routeId: string, preparationId: string | null): number {
  const wins = SEEDS.filter((seed) => simulateExpedition(input(routeId, preparationId, seed)).outcome === 'victory');

  return wins.length / SEEDS.length;
}

function everyResult(): ExpeditionResult[] {
  const routeIds = ['low-road', 'high-pass', 'stroll', 'sure-ambush', 'abyss', 'fair-abyss', 'stalemate'];
  const preparationIds = [null, 'whetstone', 'padding'];

  return routeIds.flatMap((routeId) =>
    preparationIds.flatMap((preparationId) =>
      SEEDS.slice(0, 40).map((seed) => simulateExpedition(input(routeId, preparationId, seed))),
    ),
  );
}

/** Replays the events and fails on anything a playback could not show coherently. */
function expectConsistentEvents(result: ExpeditionResult): void {
  const health = new Map<string, number>();
  const defeated = new Set<string>();
  let previousTick = -1;
  let lastAttackTick = -1;

  for (const event of result.events) {
    expect(event.tick).toBeGreaterThanOrEqual(previousTick);
    previousTick = event.tick;

    if (event.type === 'attack') {
      expect(event.tick).toBeGreaterThan(lastAttackTick);
      expect(defeated.has(event.actorId)).toBe(false);
      expect(defeated.has(event.targetId)).toBe(false);
      expect(event.damage).toBeGreaterThanOrEqual(1);
      expect(event.targetHealth).toBeGreaterThanOrEqual(0);
      expect(event.targetHealth).toBeLessThan(health.get(event.targetId) ?? Number.POSITIVE_INFINITY);
      health.set(event.targetId, event.targetHealth);
      lastAttackTick = event.tick;
    } else if (event.type === 'defeated') {
      expect(health.get(event.combatantId)).toBe(0);
      expect(event.tick).toBe(lastAttackTick);
      defeated.add(event.combatantId);
    }
  }

  const fallen = [...health].filter(([, remaining]) => remaining === 0).map(([id]) => id);

  expect([...defeated].sort()).toEqual(fallen.sort());
  expect(result.ticks).toBe(previousTick + 1);
  expect(result.survivorIds).toEqual(party.map((member) => member.id).filter((id) => !defeated.has(id)));
}

describe('simulateExpedition', () => {
  it('gives a deeply equal result for the same input and seed', () => {
    const first = simulateExpedition(input('high-pass', 'whetstone', 2024));
    const second = simulateExpedition(input('high-pass', 'whetstone', 2024));

    expect(second).toEqual(first);
  });

  it('can give different results for different seeds', () => {
    const results = SEEDS.map((seed) => JSON.stringify(simulateExpedition(input('high-pass', null, seed))));

    expect(new Set(results).size).toBeGreaterThan(1);
  });

  it('wins an easy route and grants its reward', () => {
    const result = simulateExpedition(input('stroll', null, 7));

    expect(result.outcome).toBe('victory');
    expect(result.reward).toEqual({ itemId: 'pebble', clueId: 'stroll-clue' });
    expect(result.reasons).toEqual(['party-outlasted']);
    expect(result.survivorIds).toEqual(['traveller', 'bell-ringer']);
    expect(result.events.at(-1)).toMatchObject({ type: 'encounter-ended', encounterId: 'rat', outcome: 'won' });
  });

  it('loses a hopeless route without a reward', () => {
    const result = simulateExpedition(input('abyss', null, 7));

    expect(result.outcome).toBe('defeat');
    expect(result.reward).toBeNull();
    expect(result.reasons).toEqual(['route-too-dangerous', 'unprepared']);
    expect(result.survivorIds).toEqual([]);
    expect(result.events.at(-1)).toMatchObject({ type: 'encounter-ended', encounterId: 'colossus', outcome: 'lost' });
  });

  it('derives the reasons from the ambush, the preparation and the danger', () => {
    expect(simulateExpedition(input('sure-ambush', null, 7)).reasons).toEqual(['ambush-succeeded']);
    expect(simulateExpedition(input('sure-ambush', 'padding', 7)).reasons).toEqual([
      'ambush-succeeded',
      'preparation-held',
    ]);
    expect(simulateExpedition(input('stroll', 'padding', 7)).reasons).toEqual(['preparation-held']);
    expect(simulateExpedition(input('abyss', 'padding', 7)).reasons).toEqual(['route-too-dangerous']);
    expect(simulateExpedition(input('fair-abyss', null, 7)).reasons).toEqual(['unprepared']);
    expect(simulateExpedition(input('fair-abyss', 'padding', 7)).reasons).toEqual(['party-overwhelmed']);
  });

  it('gives the party a free opening round on an ambush', () => {
    const { events } = simulateExpedition(input('sure-ambush', null, 7));

    expect(events[0]).toMatchObject({ type: 'encounter-started', ambush: true });
    // The rat is the slowest, so without the ambush it would still act after the party.
    expect(events.filter((event) => event.type === 'attack' && event.actorId === 'rat')).toEqual([]);
  });

  it('acts in descending speed and breaks ties by id', () => {
    const { events } = simulateExpedition(input('high-pass', null, 3));
    const attackers = events
      .filter((event) => event.type === 'attack')
      .slice(0, 4)
      .map((event) => event.actorId);

    expect(events[0]).toMatchObject({ type: 'encounter-started', ambush: false });
    // bell-ringer (7), then the wolves (6) by id, then traveller (5).
    expect(attackers).toEqual(['bell-ringer', 'wolf-a', 'wolf-b', 'traveller']);
  });

  it('carries health over between encounters', () => {
    // The traveller starts with 30 health plus 8 from the padding.
    const fullHealth = 38;
    const results = SEEDS.map((seed) => simulateExpedition(input('high-pass', 'padding', seed)));
    const carried = results.some((result) => {
      const wardenStart = result.events.findIndex(
        (event) => event.type === 'encounter-started' && event.encounterId === 'warden',
      );
      const woundedBefore = result.events
        .slice(0, Math.max(wardenStart, 0))
        .some((event) => event.type === 'attack' && event.targetId === 'traveller');
      const firstHitAfter = result.events
        .slice(Math.max(wardenStart, 0))
        .find((event) => event.type === 'attack' && event.targetId === 'traveller');

      return (
        wardenStart > 0 &&
        woundedBefore &&
        firstHitAfter?.type === 'attack' &&
        firstHitAfter.targetHealth + firstHitAfter.damage < fullHealth
      );
    });

    expect(carried).toBe(true);
  });

  it('calls off a fight nobody can finish and counts it as lost', () => {
    const result = simulateExpedition(input('stalemate', 'padding', 7));

    expect(result.outcome).toBe('defeat');
    expect(result.reasons).toEqual(['party-overwhelmed']);
    expect(result.survivorIds).toEqual(['traveller', 'bell-ringer']);
    // 50 rounds of three combatants, plus the start and end of the encounter.
    expect(result.ticks).toBe(152);
  });

  it('makes the route change the win rate and the reward', () => {
    const lowRoad = winRate('low-road', null);
    const highPass = winRate('high-pass', null);

    expect(lowRoad).toBeGreaterThan(highPass + 0.1);

    const lowRoadWin = SEEDS.map((seed) => simulateExpedition(input('low-road', null, seed))).find(
      (result) => result.outcome === 'victory',
    );
    const highPassWin = SEEDS.map((seed) => simulateExpedition(input('high-pass', 'whetstone', seed))).find(
      (result) => result.outcome === 'victory',
    );

    expect(lowRoadWin?.reward).toEqual({ itemId: 'worn-map', clueId: 'low-road-clue' });
    expect(highPassWin?.reward).toEqual({ itemId: 'silver-bell', clueId: 'high-pass-clue' });
  });

  it('makes the preparation change the win rate', () => {
    const unprepared = winRate('high-pass', null);

    expect(winRate('high-pass', 'whetstone')).toBeGreaterThan(unprepared + 0.1);
    expect(winRate('high-pass', 'padding')).toBeGreaterThan(unprepared + 0.1);
  });

  it('always explains the outcome with at least one reason', () => {
    for (const result of everyResult()) {
      expect(result.reasons.length).toBeGreaterThan(0);
      expect(result.reward === null).toBe(result.outcome === 'defeat');
    }
  });

  it('emits events ordered by tick that a playback can follow', () => {
    for (const result of everyResult()) {
      expectConsistentEvents(result);
    }
  });

  it('rejects an unknown route, preparation or encounter and an empty party', () => {
    expect(() => simulateExpedition(input('missing-route', null, 1))).toThrow('Unknown route');
    expect(() => simulateExpedition(input('low-road', 'missing-preparation', 1))).toThrow('Unknown preparation');
    expect(() => simulateExpedition(input('broken', null, 1))).toThrow('Unknown encounter');
    expect(() => simulateExpedition({ ...input('low-road', null, 1), party: [] })).toThrow('Empty party');
  });

  it('rejects a route without encounters instead of granting its reward', () => {
    const empty: Chapter = { ...chapter, routes: [{ ...chapter.routes[0], id: 'empty', encounterIds: [] }] };

    expect(() => simulateExpedition({ ...input('empty', null, 1), chapter: empty })).toThrow('Empty route');
  });

  it('rejects combatants that share an id within the party or with an enemy they meet', () => {
    const twins = [party[0], { ...party[1], id: party[0].id }];
    const impostor = [party[0], combatant('wolf-a', 24, 6, 2, 7)];

    expect(() => simulateExpedition({ ...input('low-road', null, 1), party: twins })).toThrow('Duplicate combatant');
    expect(() => simulateExpedition({ ...input('low-road', null, 1), party: impostor })).toThrow('Duplicate combatant');
    // The second encounter of the route is checked as well as the first.
    expect(() =>
      simulateExpedition({ ...input('high-pass', null, 1), party: [combatant('warden', 30, 8, 3, 5)] }),
    ).toThrow('Duplicate combatant');
    // The same id is fine in an encounter the route never reaches.
    expect(() =>
      simulateExpedition({ ...input('low-road', null, 1), party: [combatant('warden', 30, 8, 3, 5)] }),
    ).not.toThrow();
  });
});
