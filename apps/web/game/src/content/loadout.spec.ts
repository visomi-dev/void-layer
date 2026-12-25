// Different parties on the same route and the same seeds: what the provisional loadout of the
// first scene changes, and which of it opens an outcome that no preparation alone reaches.

import { describe, expect, it } from 'vitest';

import { characterIds } from '../characters';
import { equip, isPartyLoadout, simulateExpedition } from '../expedition';
import type { CombatEvent, ExpeditionResult, PartyLoadout } from '../expedition';
import { locales } from '../messages';

import { equipment, firstScene, skills, startingParty } from './first-scene';
import { texts } from './texts';

const SEEDS = Array.from({ length: 200 }, (_, index) => index + 1);
const RISKY = 'bell-gallery';
const preparationIds = [null, ...firstScene.preparations.map(({ id }) => id)];
const nothing: PartyLoadout = [];

function takes(memberId: string, skillIds: readonly string[], equipmentIds: readonly string[] = []): PartyLoadout {
  return [{ memberId, skillIds, equipmentIds }];
}

function run(loadout: PartyLoadout, seed: number, preparationId: string | null = null, routeId = RISKY) {
  const party = equip(startingParty, loadout);

  return simulateExpedition({ chapter: firstScene, routeId, preparationId, party, skills, equipment, seed });
}

function won({ outcome }: ExpeditionResult) {
  return outcome === 'victory';
}

function wins(loadout: PartyLoadout, preparationId: string | null = null) {
  return SEEDS.filter((seed) => won(run(loadout, seed, preparationId))).length;
}

/** Seeds that every preparation loses with nothing taken, and that this loadout wins unprepared. */
function opened(loadout: PartyLoadout) {
  return SEEDS.filter(
    (seed) =>
      preparationIds.every((preparationId) => !won(run(nothing, seed, preparationId))) && won(run(loadout, seed)),
  );
}

function hitsOn(memberId: string, { events }: ExpeditionResult) {
  return events.filter(
    (event): event is Extract<CombatEvent, { type: 'attack' }> =>
      event.type === 'attack' && event.targetId === memberId,
  );
}

/** Seeds of the prepared risky route from which both members come back. */
function bothBack(loadout: PartyLoadout) {
  return SEEDS.filter((seed) => run(loadout, seed, 'bind-wounds').survivorIds.length === 2).length;
}

/** Seeds of the prepared risky route from which the Elf comes back. */
function elfBack(loadout: PartyLoadout) {
  return SEEDS.filter((seed) => run(loadout, seed, 'bind-wounds').survivorIds.includes('elf')).length;
}

/** The damage of every hit of the Bell-ringer on the unprepared party, over all the seeds. */
function bellRingerHits(loadout: PartyLoadout) {
  return SEEDS.map((seed) => run(loadout, seed))
    .flatMap((result) => [...hitsOn('elf', result), ...hitsOn('traveller', result)])
    .filter(({ actorId }) => actorId === 'bell-ringer')
    .map(({ damage }) => damage);
}

/** Health that the hits took off a member over the whole expedition. */
function lost({ id, maxHealth }: (typeof startingParty)[number], { events }: ExpeditionResult) {
  let health = maxHealth;
  let total = 0;

  for (const event of events) {
    if ((event.type === 'attack' || event.type === 'healed') && event.targetId === id) {
      total += Math.max(0, health - event.targetHealth);
      health = event.targetHealth;
    }
  }

  return total;
}

/** Unprepared expeditions from which a member came back after losing more health than it has. */
function outlasted(loadout: PartyLoadout) {
  return SEEDS.map((seed) => run(loadout, seed)).filter((result) =>
    startingParty.some((member) => result.survivorIds.includes(member.id) && lost(member, result) > member.maxHealth),
  );
}

describe('first scene loadout', () => {
  it('uses unique ids and stays within what the party can take', () => {
    for (const ids of [skills.map(({ id }) => id), equipment.map(({ id }) => id)]) {
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBeGreaterThanOrEqual(2);
      expect(ids.length).toBeLessThanOrEqual(4);
    }
  });

  it('adds nobody to the party and no figure to the cast', () => {
    expect(startingParty.map(({ id }) => id)).toEqual(['traveller', 'elf']);
    expect(startingParty.every(({ figureId }) => characterIds.some((known) => known === figureId))).toBe(true);
    expect(startingParty.every((member) => member.skillIds === undefined && member.equipmentIds === undefined)).toBe(
      true,
    );
  });

  it.each(locales)('has %s text for every skill and item', (locale) => {
    const entries = [
      ...skills.flatMap(({ id }) => [texts[locale].skills[id]?.name, texts[locale].skills[id]?.description]),
      ...equipment.flatMap(({ id }) => [texts[locale].equipment[id]?.name, texts[locale].equipment[id]?.description]),
    ];

    expect(entries.filter((entry) => typeof entry !== 'string' || entry.trim() === '')).toEqual([]);
    expect(Object.keys(texts[locale].skills)).toEqual(skills.map(({ id }) => id));
    expect(Object.keys(texts[locale].equipment)).toEqual(equipment.map(({ id }) => id));
  });

  it('resolves every route with everything the party can take at once', () => {
    const full: PartyLoadout = [
      { memberId: 'traveller', skillIds: ['steady-guard', 'heavy-strike'], equipmentIds: ['shield'] },
      { memberId: 'elf', skillIds: ['mend'], equipmentIds: ['charm'] },
    ];

    expect(isPartyLoadout(full)).toBe(true);

    for (const route of firstScene.routes) {
      for (const preparationId of preparationIds) {
        const result = run(full, 1, preparationId, route.id);

        expect(result.reward).toEqual(result.outcome === 'victory' ? route.reward : null);
      }
    }
  });

  it('plays the party that takes nothing exactly as the party of the scene', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      expect(run(nothing, seed)).toEqual(
        simulateExpedition({ chapter: firstScene, party: startingParty, routeId: RISKY, preparationId: null, seed }),
      );
    }
  });

  // The unprepared party wins the risky route on 16 of the 200 seeds.
  it.each([
    ['the shield on the Traveller', takes('traveller', [], ['shield']), 61],
    ['the charm on the Elf', takes('elf', [], ['charm']), 93],
    ['the steady guard on the Elf', takes('elf', ['steady-guard']), 123],
    ['the mend on the Elf', takes('elf', ['mend']), 47],
    ['the heavy strike on the Traveller', takes('traveller', ['heavy-strike']), 108],
  ])('wins the risky route more often with %s than with nothing', (_name, loadout, expected) => {
    expect(wins(nothing)).toBe(16);
    expect(wins(loadout)).toBe(expected);
  });

  it('matters who takes it: mending costs the Traveller more attacks than it gives back', () => {
    expect(wins(takes('traveller', ['mend']))).toBeLessThan(wins(nothing));
    expect(wins(takes('elf', ['mend']))).toBeGreaterThan(wins(nothing));
  });

  describe('opens what no preparation reaches', () => {
    it('loses some seeds of the risky route whatever is prepared', () => {
      expect(opened(nothing)).toEqual([]);
      expect(
        SEEDS.filter((seed) => preparationIds.every((preparationId) => !won(run(nothing, seed, preparationId)))),
      ).toHaveLength(12);
    });

    it.each([
      ['the charm', takes('elf', [], ['charm']), [152]],
      ['the steady guard', takes('elf', ['steady-guard']), [4, 12, 22, 47, 70, 98, 183]],
      ['the mend', takes('elf', ['mend']), [22, 47, 183]],
    ])('wins some of them unprepared with %s alone', (_name, loadout, seeds) => {
      expect(opened(loadout)).toEqual(seeds);
    });

    it('never does so with the shield, which only adds to a number', () => {
      expect(opened(takes('traveller', [], ['shield']))).toEqual([]);
    });
  });

  describe('the charm', () => {
    const charmed = takes('elf', [], ['charm']);

    it('keeps the Elf standing through the hit that defeats it without the charm, the fight being the same until then', () => {
      let spent = 0;

      for (const seed of SEEDS) {
        const { events } = run(charmed, seed);
        const plain = run(nothing, seed).events;
        const index = events.findIndex((event) => event.type === 'warded');

        if (index === -1) {
          // Never needed: the expedition is the one of the party that took nothing.
          expect(events).toEqual(plain);
        } else {
          spent += 1;

          expect(events.slice(0, index - 1)).toEqual(plain.slice(0, index - 1));
          expect(plain[index - 1]).toMatchObject({ type: 'attack', targetId: 'elf', targetHealth: 0 });
          expect(events[index - 1]).toMatchObject({ type: 'attack', targetId: 'elf', targetHealth: 1 });
        }
      }

      expect(spent).toBeGreaterThan(SEEDS.length / 2);
    });

    it('brings both members back from fights that only one, or none, returns from without it', () => {
      expect(bothBack(nothing)).toBe(61);
      expect(bothBack(charmed)).toBe(126);
    });
  });

  describe('the steady guard', () => {
    const guarded = takes('elf', ['steady-guard']);

    it('makes a hit of the Bell-ringer land for 1, which it never does on the party that took nothing', () => {
      expect(Math.min(...bellRingerHits(nothing))).toBeGreaterThan(5);
      expect(Math.min(...bellRingerHits(guarded))).toBe(1);
    });

    it('changes who comes back', () => {
      expect(elfBack(guarded)).toBeGreaterThan(elfBack(nothing) * 2);
    });
  });

  describe('the mend', () => {
    it('lets a member lose more health than it has and still come back', () => {
      expect(outlasted(nothing)).toEqual([]);
      expect(outlasted(takes('elf', ['mend'])).length).toBeGreaterThan(0);
    });
  });
});
