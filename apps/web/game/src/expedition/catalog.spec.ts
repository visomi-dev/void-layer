import { describe, expect, it } from 'vitest';

import { simulateExpedition } from './index';
import type { Chapter, Combatant, Equipment, ExpeditionInput, Skill } from './index';

const ally: Combatant = { id: 'ally-1', figureId: 'ally-1', maxHealth: 30, attack: 8, defense: 2, speed: 5 };
const enemy: Combatant = { id: 'enemy-1', figureId: 'enemy-1', maxHealth: 16, attack: 7, defense: 1, speed: 4 };

const chapter: Chapter = {
  id: 'chapter-a',
  routes: [
    {
      id: 'route-a',
      encounterIds: ['encounter-a'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'reward-a', clueId: 'clue-a' },
    },
  ],
  preparations: [],
  encounters: [{ id: 'encounter-a', enemies: [enemy] }],
};

const strike: Skill = { id: 'strike', kind: 'strike', cooldown: 4, multiplier: 2, target: 'random' };
const guard: Skill = { id: 'guard', kind: 'guard', cooldown: 4, reduction: 0.5 };
const heal: Skill = { id: 'heal', kind: 'heal', cooldown: 4, amount: 8 };
const passive: Skill = { id: 'passive', kind: 'passive', bonus: { attack: 2 } };
const item: Equipment = { id: 'item-1', bonus: { defense: 1 } };

/** Nobody carries anything: the catalog alone decides whether the input is accepted. */
function run(catalog: Pick<ExpeditionInput, 'equipment' | 'skills'>) {
  return () =>
    simulateExpedition({ chapter, routeId: 'route-a', preparationId: null, party: [ally], seed: 1, ...catalog });
}

describe('catalog', () => {
  it('accepts skills and equipment with numbers in range, bounds included', () => {
    const skills = [strike, heal, passive, { ...guard, cooldown: 1, reduction: 1 }];

    expect(run({ skills, equipment: [item, { id: 'item-2', bonus: { attack: -1 } }] })).not.toThrow();
    expect(run({})).not.toThrow();
  });

  it.each<readonly [string, Skill]>([
    ['cooldown-zero', { ...strike, cooldown: 0 }],
    ['cooldown-fraction', { ...heal, cooldown: 1.5 }],
    ['cooldown-nan', { ...guard, cooldown: Number.NaN }],
    ['cooldown-infinite', { ...strike, cooldown: Number.POSITIVE_INFINITY }],
    ['multiplier-nan', { ...strike, multiplier: Number.NaN }],
    ['multiplier-zero', { ...strike, multiplier: 0 }],
    ['multiplier-negative', { ...strike, multiplier: -2 }],
    ['multiplier-infinite', { ...strike, multiplier: Number.POSITIVE_INFINITY }],
    ['amount-negative', { ...heal, amount: -100 }],
    ['amount-zero', { ...heal, amount: 0 }],
    ['amount-nan', { ...heal, amount: Number.NaN }],
    ['amount-infinite', { ...heal, amount: Number.POSITIVE_INFINITY }],
    ['reduction-zero', { ...guard, reduction: 0 }],
    ['reduction-negative', { ...guard, reduction: -0.5 }],
    ['reduction-over-one', { ...guard, reduction: 1.01 }],
    ['reduction-nan', { ...guard, reduction: Number.NaN }],
    ['bonus-nan', { ...passive, bonus: { attack: Number.NaN } }],
    ['bonus-infinite', { ...passive, bonus: { maxHealth: Number.POSITIVE_INFINITY } }],
  ])('rejects the skill %s before the first tick', (_, skill) => {
    expect(run({ skills: [skill] })).toThrow('Invalid skill');
  });

  it.each<readonly [string, Equipment]>([
    ['bonus-nan', { id: 'item-2', bonus: { defense: Number.NaN } }],
    ['bonus-infinite', { id: 'item-2', bonus: { speed: Number.NEGATIVE_INFINITY } }],
  ])('rejects the item %s before the first tick', (_, entry) => {
    expect(run({ equipment: [item, entry] })).toThrow('Invalid equipment');
  });

  it('rejects two definitions with the same id', () => {
    expect(run({ skills: [strike, { ...heal, id: 'strike' }] })).toThrow('Duplicate skill definition');
    expect(run({ skills: [strike, strike] })).toThrow('Duplicate skill definition');
    expect(run({ equipment: [item, { id: 'item-1', bonus: { attack: 1 } }] })).toThrow(
      'Duplicate equipment definition',
    );
    // A skill and an item live in separate catalogs and may share an id.
    expect(run({ skills: [strike], equipment: [{ id: 'strike', bonus: {} }] })).not.toThrow();
  });
});
