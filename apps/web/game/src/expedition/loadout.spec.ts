import { describe, expect, it } from 'vitest';

import { simulateExpedition } from './index';
import type { Chapter, Combatant, CombatEvent, Equipment, ExpeditionInput, ExpeditionResult, Skill } from './index';

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);
const COOLDOWN = 8;
const HEAL_AMOUNT = 8;

type Loadout = Pick<Combatant, 'equipmentIds' | 'skillIds'>;

function combatant(
  id: string,
  stats: readonly [maxHealth: number, attack: number, defense: number, speed: number],
  loadout: Loadout = {},
): Combatant {
  const [maxHealth, attack, defense, speed] = stats;

  return { id, figureId: id, maxHealth, attack, defense, speed, ...loadout };
}

const skills: readonly Skill[] = [
  { id: 'passive', kind: 'passive', bonus: { attack: 2 } },
  { id: 'strike', kind: 'strike', cooldown: COOLDOWN, multiplier: 2, target: 'lowest-health' },
  { id: 'strike-short', kind: 'strike', cooldown: 4, multiplier: 2, target: 'lowest-health' },
  { id: 'strike-random', kind: 'strike', cooldown: COOLDOWN, multiplier: 2, target: 'random' },
  { id: 'guard', kind: 'guard', cooldown: COOLDOWN, reduction: 0.9 },
  { id: 'guard-full', kind: 'guard', cooldown: COOLDOWN, reduction: 1 },
  { id: 'heal', kind: 'heal', cooldown: COOLDOWN, amount: HEAL_AMOUNT },
];

const equipment: readonly Equipment[] = [
  { id: 'item-1', bonus: { attack: 3 } },
  { id: 'item-2', bonus: { maxHealth: 8, defense: 1 } },
  { id: 'item-3', bonus: { defense: 100 } },
];

const reward = { itemId: 'reward-a', clueId: 'clue-a' };

const chapter: Chapter = {
  id: 'chapter-a',
  routes: [
    { id: 'route-a', encounterIds: ['encounter-a', 'encounter-b'], danger: 1, ambushChance: 0, reward },
    // A single enemy that hits hard enough for a guard to be worth a turn.
    { id: 'route-b', encounterIds: ['encounter-a', 'encounter-c'], danger: 1, ambushChance: 0, reward },
    { id: 'route-c', encounterIds: ['encounter-a'], danger: 1, ambushChance: 0, reward },
    { id: 'route-d', encounterIds: ['encounter-a', 'encounter-d'], danger: 1, ambushChance: 0, reward },
    // Duels: one ally against one enemy, the ally first in every round.
    { id: 'route-e', encounterIds: ['encounter-b'], danger: 1, ambushChance: 0, reward },
    { id: 'route-f', encounterIds: ['encounter-c'], danger: 1, ambushChance: 0, reward },
    // The party always acts first unseen, so the first enemy falls before it can hit.
    { id: 'route-g', encounterIds: ['encounter-e', 'encounter-c'], danger: 1, ambushChance: 1, reward },
  ],
  preparations: [{ id: 'preparation-a', bonus: { maxHealth: 5 } }],
  encounters: [
    { id: 'encounter-a', enemies: [combatant('enemy-1', [16, 7, 1, 6]), combatant('enemy-2', [16, 7, 1, 4])] },
    { id: 'encounter-b', enemies: [combatant('enemy-3', [40, 9, 2, 4])] },
    { id: 'encounter-c', enemies: [combatant('enemy-4', [30, 24, 2, 4])] },
    { id: 'encounter-d', enemies: [combatant('enemy-5', [40, 9, 2, 4], { skillIds: ['missing-skill'] })] },
    { id: 'encounter-e', enemies: [combatant('enemy-6', [1, 1, 0, 1])] },
  ],
};

const allyOne = combatant('ally-1', [30, 8, 2, 5]);
const allyTwo = combatant('ally-2', [24, 6, 1, 7]);
const plainParty = [allyOne, allyTwo];

/** An input as it was before skills and equipment: no catalog at all. */
function bareInput(routeId: string, party: readonly Combatant[], seed: number): ExpeditionInput {
  return { chapter, routeId, preparationId: null, party, seed };
}

function input(routeId: string, party: readonly Combatant[], seed: number): ExpeditionInput {
  return { ...bareInput(routeId, party, seed), skills, equipment };
}

function results(routeId: string, party: readonly Combatant[]): ExpeditionResult[] {
  return SEEDS.map((seed) => simulateExpedition(input(routeId, party, seed)));
}

function winRate(routeId: string, party: readonly Combatant[]): number {
  return results(routeId, party).filter(({ outcome }) => outcome === 'victory').length / SEEDS.length;
}

/** Runs the route with the first ally alone, carrying the loadout. */
function runAlone(routeId: string, loadout: Loadout, seed = 1, preparationId: string | null = null): ExpeditionResult {
  return simulateExpedition({ ...input(routeId, [{ ...allyOne, ...loadout }], seed), preparationId });
}

type SkillUsed = Extract<CombatEvent, { type: 'skill-used' }>;

function skillUses(result: ExpeditionResult, skillId: string): SkillUsed[] {
  return result.events.filter((event): event is SkillUsed => event.type === 'skill-used' && event.skillId === skillId);
}

/** Tick and damage of each hit on the first ally, in order. */
function hitsTaken(result: ExpeditionResult): (readonly [tick: number, damage: number])[] {
  return result.events.flatMap((event) =>
    event.type === 'attack' && event.targetId === 'ally-1' ? [[event.tick, event.damage] as const] : [],
  );
}

describe('equipment', () => {
  it('adds its bonus to the stats of the carrier', () => {
    const armoured = [{ ...allyOne, equipmentIds: ['item-3'] }];
    const hits = results('route-c', armoured).flatMap(({ events }) =>
      events.filter((event) => event.type === 'attack' && event.targetId === 'ally-1'),
    );

    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((event) => event.type === 'attack' && event.damage === 1)).toBe(true);
  });

  it('changes the win rate', () => {
    const plain = winRate('route-a', plainParty);

    expect(winRate('route-a', [{ ...allyOne, equipmentIds: ['item-1'] }, allyTwo])).toBeGreaterThan(plain + 0.1);
    expect(winRate('route-a', [{ ...allyOne, equipmentIds: ['item-2'] }, allyTwo])).toBeGreaterThan(plain + 0.1);
  });

  it('reports the maximum health of everyone in the encounter with every bonus counted', () => {
    const armoured: Chapter = {
      ...chapter,
      encounters: [{ id: 'encounter-a', enemies: [combatant('enemy-1', [16, 7, 1, 6], { equipmentIds: ['item-2'] })] }],
    };
    const tough: Skill = { id: 'passive-health', kind: 'passive', bonus: { maxHealth: 3 } };
    const result = simulateExpedition({
      ...input('route-c', [{ ...allyOne, equipmentIds: ['item-2'], skillIds: ['passive-health'] }, allyTwo], 1),
      chapter: armoured,
      skills: [...skills, tough],
      preparationId: 'preparation-a',
    });

    // 30 of its own, 8 from the item, 3 from the passive and 5 from the preparation.
    expect(result.events[0]).toMatchObject({
      type: 'encounter-started',
      roster: [
        { id: 'ally-1', maxHealth: 46 },
        { id: 'ally-2', maxHealth: 29 },
        { id: 'enemy-1', maxHealth: 24 },
      ],
    });
  });

  it('stacks with the preparation and with other items', () => {
    const both = { equipmentIds: ['item-2', 'item-3'] };
    // 30 of its own, 8 from the item and 5 from the preparation, less the first hit.
    const firstHit = runAlone('route-c', { equipmentIds: ['item-2'] }, 1, 'preparation-a').events.find(
      (event) => event.type === 'attack' && event.targetId === 'ally-1',
    );

    expect(firstHit?.type === 'attack' && firstHit.targetHealth + firstHit.damage).toBe(43);
    expect(SEEDS.every((seed) => runAlone('route-c', both, seed, 'preparation-a').outcome === 'victory')).toBe(true);
  });
});

describe('skills', () => {
  it('makes a passive change the win rate', () => {
    const plain = winRate('route-a', plainParty);

    expect(winRate('route-a', [allyOne, { ...allyTwo, skillIds: ['passive'] }])).toBeGreaterThan(plain + 0.1);
  });

  it('makes a party with a healer survive the route more often', () => {
    const plain = winRate('route-a', plainParty);

    expect(winRate('route-a', [allyOne, { ...allyTwo, skillIds: ['heal'] }])).toBeGreaterThan(plain + 0.2);
  });

  it('makes a striker win the route more often', () => {
    const plain = winRate('route-a', plainParty);

    expect(winRate('route-a', [{ ...allyOne, skillIds: ['strike'] }, allyTwo])).toBeGreaterThan(plain + 0.2);
    expect(winRate('route-a', [{ ...allyOne, skillIds: ['strike-random'] }, allyTwo])).toBeGreaterThan(plain + 0.2);
  });

  it('makes a guard pay off against a heavy hitter', () => {
    const plain = winRate('route-b', plainParty);

    expect(winRate('route-b', [allyOne, { ...allyTwo, skillIds: ['guard'] }])).toBeGreaterThan(plain + 0.05);
  });

  it('strikes the enemy with the lowest health on the tick of the skill', () => {
    const striker = [{ ...allyOne, skillIds: ['strike'] }, allyTwo];
    let strikes = 0;

    for (const { events } of results('route-c', striker)) {
      const health = new Map(chapter.encounters[0].enemies.map((enemy) => [enemy.id, enemy.maxHealth]));

      for (const [index, event] of events.entries()) {
        if (event.type === 'skill-used') {
          const standing = [...health.values()].filter((remaining) => remaining > 0);

          expect(health.get(event.targetId)).toBe(Math.min(...standing));
          expect(events[index + 1]).toMatchObject({
            type: 'attack',
            tick: event.tick,
            actorId: 'ally-1',
            targetId: event.targetId,
          });
          strikes += 1;
        } else if (event.type === 'attack' && health.has(event.targetId)) {
          health.set(event.targetId, event.targetHealth);
        }
      }
    }

    expect(strikes).toBeGreaterThan(0);
  });

  it('rests a skill for its cooldown in ticks', () => {
    const striker = [{ ...allyOne, skillIds: ['strike'] }, allyTwo];
    const gaps = results('route-a', striker).flatMap((result) => {
      const ticks = skillUses(result, 'strike').map(({ tick }) => tick);

      return ticks.slice(1).map((tick, index) => tick - ticks[index]);
    });

    expect(gaps.length).toBeGreaterThan(0);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(COOLDOWN);
  });

  it('has a skill ready again exactly its cooldown in ticks after it was used', () => {
    // Tick 0 opens the encounter and the two take turns from tick 1, the ally on the odd ticks.
    for (const seed of SEEDS) {
      const uses = skillUses(runAlone('route-e', { skillIds: ['strike-short'] }, seed), 'strike-short');

      expect(uses.slice(0, 2).map(({ tick }) => tick)).toEqual([1, 5]);
    }
  });

  it('spends a guard on the first hit and leaves the second one whole', () => {
    const result = runAlone('route-f', { skillIds: ['guard'] });

    expect(skillUses(result, 'guard').map(({ tick, targetId }) => [tick, targetId])).toEqual([[1, 'ally-1']]);
    // The same enemy hits for 2 through the guard and for 22 once it is spent.
    expect(hitsTaken(result).slice(0, 2)).toEqual([
      [2, 2],
      [4, 22],
    ]);
  });

  it('carries an unspent guard into the next encounter, where it is spent on the first hit', () => {
    const result = runAlone('route-g', { skillIds: ['guard'] });
    const second = result.events.find((event) => event.type === 'encounter-started' && event.tick > 0);

    // Raised in the first encounter, which ends before anyone hits the ally.
    expect(skillUses(result, 'guard')[0]).toMatchObject({ tick: 1, targetId: 'ally-1' });
    expect(second?.tick).toBe(4);
    expect(hitsTaken(result).slice(0, 2)).toEqual([
      [7, 2],
      [9, 21],
    ]);
  });

  it('takes the reduction of a guard off the next hit only', () => {
    const guardian = [{ ...allyOne, skillIds: ['guard-full'] }, allyTwo];
    let guardedHits = 0;

    for (const result of results('route-c', guardian)) {
      const [guard] = skillUses(result, 'guard-full');
      const hits = result.events.filter(
        (event) => event.type === 'attack' && event.tick > guard.tick && event.targetId === guard.targetId,
      );

      if (hits.length > 0) {
        expect(hits[0]).toMatchObject({ damage: 1 });
        guardedHits += 1;
      }
    }

    expect(guardedHits).toBeGreaterThan(0);

    const everyHit = results('route-c', guardian).flatMap(({ events }) =>
      events.filter((event) => event.type === 'attack' && event.targetId.startsWith('ally')),
    );

    // The enemies hit for more than 1 otherwise, so the guard cannot have stayed up.
    expect(everyHit.some((event) => event.type === 'attack' && event.damage > 1)).toBe(true);
  });

  it('heals a wounded ally without exceeding the amount or the maximum health', () => {
    const maxHealth = new Map(plainParty.map((member) => [member.id, member.maxHealth]));
    let heals = 0;

    for (const { events } of results('route-a', [allyOne, { ...allyTwo, skillIds: ['heal'] }])) {
      const health = new Map(maxHealth);

      for (const [index, event] of events.entries()) {
        if (event.type === 'attack' && health.has(event.targetId)) {
          health.set(event.targetId, event.targetHealth);
        } else if (event.type === 'healed') {
          const before = health.get(event.targetId) ?? 0;

          expect(events[index - 1]).toMatchObject({ type: 'skill-used', tick: event.tick, targetId: event.targetId });
          expect(before).toBeGreaterThan(0);
          expect(event.amount).toBeGreaterThanOrEqual(1);
          expect(event.amount).toBeLessThanOrEqual(HEAL_AMOUNT);
          expect(event.targetHealth).toBe(before + event.amount);
          expect(event.targetHealth).toBeLessThanOrEqual(maxHealth.get(event.targetId) ?? 0);
          health.set(event.targetId, event.targetHealth);
          heals += 1;
        }
      }
    }

    expect(heals).toBeGreaterThan(0);
  });

  it('spends one tick on each action, whether a skill or an attack', () => {
    const party = [
      { ...allyOne, skillIds: ['guard', 'strike'], equipmentIds: ['item-2'] },
      { ...allyTwo, skillIds: ['heal', 'passive'], equipmentIds: ['item-1'] },
    ];

    for (const result of [...results('route-a', party), ...results('route-b', party)]) {
      const ticks = [...new Set(result.events.map(({ tick }) => tick))];
      const actions = result.events.filter(({ type }) => !(type === 'defeated' || type === 'healed'));
      const skillStrikes = result.events.filter(
        (event, index) => event.type === 'attack' && result.events[index - 1]?.tick === event.tick,
      );

      expect(ticks).toEqual(ticks.map((_, index) => index));
      expect(result.ticks).toBe(ticks.length);
      // A strike is the only action that logs two of these events on its tick.
      expect(actions.length - skillStrikes.length).toBe(ticks.length);
    }
  });

  it('lets enemies use skills as well', () => {
    const healed: Chapter = {
      ...chapter,
      encounters: [{ id: 'encounter-a', enemies: [combatant('enemy-1', [40, 7, 1, 6], { skillIds: ['heal'] })] }],
    };
    const result = simulateExpedition({ ...input('route-c', plainParty, 1), chapter: healed });

    const heals = skillUses(result, 'heal');

    expect(heals.length).toBeGreaterThan(0);
    expect(heals.every(({ actorId, targetId }) => actorId === 'enemy-1' && targetId === 'enemy-1')).toBe(true);
  });
});

describe('loadouts', () => {
  it('gives a deeply equal result for the same input and seed', () => {
    const party = [
      { ...allyOne, skillIds: ['guard', 'strike-random'], equipmentIds: ['item-2'] },
      { ...allyTwo, skillIds: ['heal', 'passive'], equipmentIds: ['item-1'] },
    ];

    expect(simulateExpedition(input('route-a', party, 2024))).toEqual(
      simulateExpedition(input('route-a', party, 2024)),
    );
  });

  it('leaves a party without skills or equipment unaffected by the catalog', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const result = simulateExpedition(bareInput('route-a', plainParty, seed));

      expect(simulateExpedition(input('route-a', plainParty, seed))).toEqual(result);
      expect(result.events.some((event) => event.type === 'skill-used' || event.type === 'healed')).toBe(false);
    }
  });

  it('rejects unknown skills and equipment, for the party and for enemies on the route', () => {
    expect(() => runAlone('route-a', { skillIds: ['missing-skill'] })).toThrow('Unknown skill');
    expect(() => runAlone('route-a', { equipmentIds: ['missing-item'] })).toThrow('Unknown equipment');
    // An item is not a skill, and the other way around.
    expect(() => runAlone('route-a', { skillIds: ['item-1'] })).toThrow('Unknown skill');
    expect(() => runAlone('route-a', { equipmentIds: ['heal'] })).toThrow('Unknown equipment');
    // The enemy with the unknown skill waits in the second encounter of the route.
    expect(() => runAlone('route-d', {})).toThrow('Unknown skill');
    expect(() => runAlone('route-a', {})).not.toThrow();
  });

  it('rejects ids when the input has no catalog', () => {
    const healer = [{ ...allyOne, skillIds: ['heal'] }];
    const carrier = [{ ...allyOne, equipmentIds: ['item-1'] }];

    expect(() => simulateExpedition(bareInput('route-a', healer, 1))).toThrow('Unknown skill');
    expect(() => simulateExpedition(bareInput('route-a', carrier, 1))).toThrow('Unknown equipment');
  });

  it('rejects more skills or items than there are slots, and repeated ones', () => {
    expect(() => runAlone('route-a', { skillIds: ['heal', 'guard', 'strike'] })).toThrow('Over the skill limit');
    expect(() => runAlone('route-a', { equipmentIds: ['item-1', 'item-2', 'item-3'] })).toThrow(
      'Over the equipment limit',
    );
    expect(() => runAlone('route-a', { skillIds: ['heal', 'heal'] })).toThrow('Duplicate skill');
    expect(() => runAlone('route-a', { equipmentIds: ['item-1', 'item-1'] })).toThrow('Duplicate equipment');
    expect(() =>
      runAlone('route-a', { skillIds: ['heal', 'guard'], equipmentIds: ['item-1', 'item-2'] }),
    ).not.toThrow();
  });
});

function wardedAt({ events }: Pick<ExpeditionResult, 'events'>): number {
  return events.findIndex((event) => event.type === 'warded');
}

describe('wards', () => {
  const catalog: readonly Equipment[] = [
    ...equipment,
    { id: 'ward', bonus: {}, ward: true },
    { id: 'ward-spare', bonus: {}, ward: true },
  ];
  // Alone against the heavy hitter of route F, the first ally always falls to its second hit at the latest.
  const carrier = [{ ...allyOne, equipmentIds: ['ward'] }];

  function runWarded(routeId: string, party: readonly Combatant[], seed: number): ExpeditionResult {
    return simulateExpedition({ ...input(routeId, party, seed), equipment: catalog });
  }

  it('leaves the carrier at 1 health on the hit that would have defeated it', () => {
    for (const seed of SEEDS) {
      const plain = simulateExpedition(input('route-f', [allyOne], seed));
      const warded = runWarded('route-f', carrier, seed);
      const index = wardedAt(warded);
      const blow = warded.events[index - 1];

      expect(index).toBeGreaterThan(0);
      // Up to that hit both fights are the same: a ward draws nothing from the random stream.
      expect(warded.events.slice(0, index - 1)).toEqual(plain.events.slice(0, index - 1));
      expect(plain.events[index - 1]).toMatchObject({ type: 'attack', targetId: 'ally-1', targetHealth: 0 });
      expect(plain.events[index]).toEqual({ type: 'defeated', tick: blow.tick, combatantId: 'ally-1' });
      // The hit keeps its damage; only what it leaves changes, and the ward says why on the same tick.
      expect(blow).toEqual({ ...plain.events[index - 1], targetHealth: 1 });
      expect(warded.events[index]).toEqual({
        type: 'warded',
        tick: blow.tick,
        targetId: 'ally-1',
        equipmentId: 'ward',
      });
    }
  });

  it('is spent once, so the next hit defeats the carrier', () => {
    let fallen = 0;

    for (const seed of SEEDS) {
      const { events } = runWarded('route-f', carrier, seed);
      const next = events
        .slice(wardedAt({ events }) + 1)
        .find((event) => event.type === 'attack' && event.targetId === 'ally-1');

      expect(events.filter((event) => event.type === 'warded')).toHaveLength(1);

      if (next) {
        expect(next).toMatchObject({ targetHealth: 0 });
        fallen += 1;
      }
    }

    expect(fallen).toBeGreaterThan(SEEDS.length / 2);
  });

  it('spends one ward at a time when the carrier has two', () => {
    const twice = [{ ...allyOne, equipmentIds: ['ward', 'ward-spare'] }];
    const spent = SEEDS.map((seed) =>
      runWarded('route-f', twice, seed).events.flatMap((event) => (event.type === 'warded' ? [event.equipmentId] : [])),
    );

    expect(spent.every((ids) => ids[0] === 'ward' && (ids.length === 1 || ids[1] === 'ward-spare'))).toBe(true);
    expect(spent.every((ids) => ids.length <= 2)).toBe(true);
    expect(spent.some((ids) => ids.length === 2)).toBe(true);
  });

  it('changes nothing while no hit would defeat the carrier', () => {
    const party = [{ ...allyOne, equipmentIds: ['ward'] }, allyTwo];
    const unspent = SEEDS.map((seed) => [runWarded('route-c', party, seed), seed] as const).filter(
      ([result]) => wardedAt(result) === -1,
    );

    expect(unspent.length).toBeGreaterThan(0);

    for (const [result, seed] of unspent) {
      expect(result).toEqual(simulateExpedition(input('route-c', plainParty, seed)));
    }
  });

  it('wins fights that the same party loses without it', () => {
    const party = [allyOne, { ...allyTwo, equipmentIds: ['ward'] }];
    const turned = SEEDS.filter(
      (seed) =>
        simulateExpedition(input('route-b', plainParty, seed)).outcome === 'defeat' &&
        runWarded('route-b', party, seed).outcome === 'victory',
    );

    expect(turned.length).toBeGreaterThan(0);
  });

  it('rejects a ward that is not a flag', () => {
    const item = { id: 'ward', bonus: {}, ward: 1 } as unknown as Equipment;

    expect(() => simulateExpedition({ ...input('route-c', plainParty, 1), equipment: [item] })).toThrow(
      'Invalid equipment',
    );
  });
});
