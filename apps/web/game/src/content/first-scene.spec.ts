import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { characterIds } from '../characters';
import { simulateExpedition } from '../expedition';
import { locales } from '../messages';
import { stageSlots } from '../scene/layout';
import type { OutcomeReason } from '../expedition';

import { firstScene, startingParty } from './first-scene';
import { texts } from './texts';

const reasons: readonly OutcomeReason[] = [
  'ambush-succeeded',
  'preparation-held',
  'party-outlasted',
  'route-too-dangerous',
  'party-overwhelmed',
  'unprepared',
];
const combatants = [...startingParty, ...firstScene.encounters.flatMap(({ enemies }) => enemies)];
const preparationIds = [null, ...firstScene.preparations.map(({ id }) => id)];
const seeds = Array.from({ length: 200 }, (_, index) => index + 1);

function winRate(routeId: string, preparationId: string | null) {
  const wins = seeds.filter((seed) => {
    const input = { chapter: firstScene, party: startingParty, routeId, preparationId, seed };

    return simulateExpedition(input).outcome === 'victory';
  });

  return wins.length / seeds.length;
}

function textKeys(locale: (typeof locales)[number]) {
  return Object.entries(texts[locale]).flatMap(([group, entries]) =>
    Object.keys(entries).map((key) => `${group}.${key}`),
  );
}

describe('first scene content', () => {
  it('uses unique ids', () => {
    for (const ids of [
      firstScene.routes.map(({ id }) => id),
      firstScene.preparations.map(({ id }) => id),
      firstScene.encounters.map(({ id }) => id),
      combatants.map(({ id }) => id),
      firstScene.routes.map(({ reward }) => reward.itemId),
      firstScene.routes.map(({ reward }) => reward.clueId),
    ]) {
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('references only encounters and figures that exist', () => {
    const encounterIds = firstScene.encounters.map(({ id }) => id);

    expect(firstScene.routes.flatMap((route) => route.encounterIds).filter((id) => !encounterIds.includes(id))).toEqual(
      [],
    );
    expect(
      combatants.map(({ figureId }) => figureId).filter((id) => characterIds.every((known) => !(known === id))),
    ).toEqual([]);
  });

  it('fits the party and every encounter in the slots of the stage', () => {
    expect(startingParty.length).toBeLessThanOrEqual(stageSlots.party.length);

    for (const { enemies } of firstScene.encounters) {
      expect(enemies.length).toBeLessThanOrEqual(stageSlots.enemy.length);
    }
  });

  it.each(locales)('has %s text for every id of the chapter', (locale) => {
    const text = texts[locale];
    const entries = [
      text.chapters[firstScene.id]?.title,
      text.chapters[firstScene.id]?.objective,
      ...(text.chapters[firstScene.id]?.intro ?? [undefined]),
      ...Object.values(text.ui),
      ...reasons.map((reason) => text.reasons[reason]),
      ...firstScene.encounters.map(({ id }) => text.encounters[id]),
      ...combatants.map(({ id }) => text.combatants[id]),
      ...firstScene.preparations.flatMap(({ id }) => [text.preparations[id]?.name, text.preparations[id]?.description]),
      ...firstScene.routes.flatMap(({ id, reward }) => [
        text.routes[id]?.name,
        text.routes[id]?.description,
        text.routes[id]?.risk,
        text.items[reward.itemId]?.name,
        text.items[reward.itemId]?.description,
        text.clues[reward.clueId]?.name,
        text.clues[reward.clueId]?.fragment,
      ]),
    ];

    expect(entries.filter((entry) => typeof entry !== 'string' || entry.trim() === '')).toEqual([]);
  });

  it('has the same text keys in every locale', () => {
    expect(textKeys('es')).toEqual(textKeys('en'));
  });

  it('resolves every route with every preparation', () => {
    for (const route of firstScene.routes) {
      for (const preparationId of preparationIds) {
        const input = { chapter: firstScene, party: startingParty, routeId: route.id, preparationId, seed: 1 };
        const result = simulateExpedition(input);

        expect(result.events.length).toBeGreaterThan(0);
        expect(result.reward).toEqual(result.outcome === 'victory' ? route.reward : null);
      }
    }
  });

  // Pinned before skills and equipment existed: the shipped scene must keep playing out the same.
  it.each([
    { routeId: 'ash-stair', preparationId: null, seed: 1, summary: ['victory', 13, 15, 59, 'traveller,elf'] },
    { routeId: 'ash-stair', preparationId: null, seed: 7, summary: ['victory', 11, 13, 49, 'traveller,elf'] },
    { routeId: 'ash-stair', preparationId: 'wax-ears', seed: 1, summary: ['victory', 13, 15, 45, 'traveller,elf'] },
    { routeId: 'ash-stair', preparationId: 'wax-ears', seed: 7, summary: ['victory', 11, 13, 42, 'traveller,elf'] },
    { routeId: 'bell-gallery', preparationId: null, seed: 1, summary: ['defeat', 22, 25, 124, ''] },
    { routeId: 'bell-gallery', preparationId: null, seed: 7, summary: ['defeat', 19, 22, 120, ''] },
    { routeId: 'bell-gallery', preparationId: 'wax-ears', seed: 1, summary: ['victory', 24, 27, 120, 'traveller'] },
    { routeId: 'bell-gallery', preparationId: 'wax-ears', seed: 7, summary: ['defeat', 21, 24, 116, ''] },
  ])('plays $routeId with $preparationId and seed $seed as it always did', ({ summary, ...choice }) => {
    const result = simulateExpedition({ chapter: firstScene, party: startingParty, ...choice });
    const damage = result.events.reduce((total, event) => total + (event.type === 'attack' ? event.damage : 0), 0);

    // Outcome, ticks, number of events, total damage dealt and survivors.
    expect([result.outcome, result.ticks, result.events.length, damage, result.survivorIds.join(',')]).toEqual(summary);
    expect(result.events.every(({ type }) => !(type === 'skill-used' || type === 'healed'))).toBe(true);
  });

  // Every field of every event, so that a change the summaries above cannot see still shows.
  it.each([
    {
      routeId: 'ash-stair',
      preparationId: 'bind-wounds',
      seed: 1,
      digest: '645bbb7616939fd4d3eaf286b539741d808a22511da54ec566b869a727990fab',
    },
    {
      routeId: 'bell-gallery',
      preparationId: 'wax-ears',
      seed: 1,
      digest: '63e0dfa966f0121e456fe82a4d3e8d4b4dd2f4b6b0f37cee8b7002023e06e7e7',
    },
    {
      routeId: 'bell-gallery',
      preparationId: null,
      seed: 7,
      digest: '15841fa333b362bb012859dfefe8d28d5483eb0d470b475642de719ead10fcef',
    },
  ])('plays every event of $routeId with $preparationId and seed $seed the same', ({ digest, ...choice }) => {
    const { events } = simulateExpedition({ chapter: firstScene, party: startingParty, ...choice });

    expect(createHash('sha256').update(JSON.stringify(events)).digest('hex')).toBe(digest);
  });

  it('makes one route safer, the other one riskier, and preparation matter', () => {
    const [safe, risky] = firstScene.routes;

    expect(safe.danger).toBeLessThan(risky.danger);
    expect(safe.ambushChance).toBeGreaterThan(risky.ambushChance);
    expect(safe.reward).not.toEqual(risky.reward);
    expect(winRate(safe.id, null)).toBeGreaterThanOrEqual(0.9);
    expect(winRate(risky.id, null)).toBeLessThan(0.3);

    for (const { id } of firstScene.preparations) {
      expect(winRate(risky.id, id)).toBeGreaterThan(0.5);
    }
  });
});
