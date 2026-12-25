import { createHash } from 'node:crypto';

import { describe, expect, it } from 'vitest';

import { equip, playExpedition, simulateExpedition } from '../expedition';
import type { Battle, Decision, ExpeditionInput, PartyLoadout, Turn } from '../expedition';

import { equipment, firstScene, skills, startingParty } from './first-scene';

const loadouts: readonly PartyLoadout[] = [
  [],
  [
    { memberId: 'traveller', skillIds: ['steady-guard'], equipmentIds: [] },
    { memberId: 'elf', skillIds: [], equipmentIds: ['charm'] },
  ],
  [
    { memberId: 'traveller', skillIds: ['steady-guard', 'heavy-strike'], equipmentIds: ['shield'] },
    { memberId: 'elf', skillIds: ['mend'], equipmentIds: ['charm'] },
  ],
];
const preparationIds = [null, ...firstScene.preparations.map(({ id }) => id)];
const seeds = Array.from({ length: 200 }, (_, index) => index + 1);

function expedition(routeId: string, preparationId: string | null, loadout: PartyLoadout, seed: number) {
  return { chapter: firstScene, party: equip(startingParty, loadout), skills, equipment, routeId, preparationId, seed };
}

/** Every route with every preparation and each loadout, over many seeds. */
const expeditions: readonly ExpeditionInput[] = firstScene.routes.flatMap(({ id }) =>
  preparationIds.flatMap((preparationId) =>
    loadouts.flatMap((loadout) => seeds.map((seed) => expedition(id, preparationId, loadout, seed))),
  ),
);

/** Plays turn by turn, as the game does: each turn the battle waits on is decided by `choose`. */
function steer(input: ExpeditionInput, choose: (turn: Turn) => Decision): { battle: Battle; decisions: Decision[] } {
  const decisions: Decision[] = [];
  let battle = playExpedition(input, decisions, false);

  while (battle.turn) {
    decisions.push(choose(battle.turn));
    battle = playExpedition(input, decisions, false);
  }

  return { battle, decisions };
}

describe('the first scene played turn by turn', () => {
  // Computed with the simulation as it was before battles could be steered, over the same
  // expeditions in the same order: an expedition that nobody steers must keep playing out the same.
  it('plays every expedition that nobody steers as it always did', () => {
    const digest = createHash('sha256');

    for (const input of expeditions) {
      digest.update(JSON.stringify(simulateExpedition(input)));
    }

    expect(expeditions).toHaveLength(4800);
    expect(digest.digest('hex')).toBe('54bb36644d81573dfeb98e8513acc456dad5328ce431dbe580a333cb40fa0d91');
  });

  it('gives the same expedition when each turn of the party is left to it, one at a time', () => {
    for (const input of expeditions) {
      const { battle, decisions } = steer(input, () => 'auto');

      expect(battle.result).toEqual(simulateExpedition(input));
      expect(battle.events).toBe(battle.result?.events);
      // Every member in every round of every encounter, and once more for an ambush.
      expect(decisions.length).toBeLessThanOrEqual(startingParty.length * 2 * 51);
    }
  });

  it('gives the same expedition when it is left to the party from any turn on', () => {
    for (const input of expeditions.filter((_, index) => index % 40 === 0)) {
      const whole = simulateExpedition(input);
      const { decisions } = steer(input, () => 'auto');

      for (let turns = 0; turns <= decisions.length; turns += 1) {
        expect(playExpedition(input, decisions.slice(0, turns), true).result).toEqual(whole);
      }
    }
  });

  it('lets the choices of the player change the outcome', () => {
    // Unprepared on the risky route, with the guard on the Traveller and the charm on the Elf.
    const input = expedition('bell-gallery', null, loadouts[1], 10);
    // The Traveller never guards: every turn is an attack on the first enemy standing.
    const { battle, decisions } = steer(input, ({ actorId, targetIds }) => ({
      actorId,
      action: 'attack',
      targetId: targetIds[0],
    }));

    expect(simulateExpedition(input).outcome).toBe('defeat');
    expect(battle.result?.outcome).toBe('victory');
    expect(battle.result?.reward).toEqual({ itemId: 'cracked-clapper', clueId: 'first-toll' });
    expect(battle.events.some(({ type }) => type === 'skill-used')).toBe(false);
    // The record alone tells the same battle again, events and outcome.
    expect(playExpedition(input, JSON.parse(JSON.stringify(decisions)) as Decision[], false)).toEqual(battle);
  });

  it('offers on each turn the enemies standing and the skills that can be used', () => {
    const input = expedition('ash-stair', null, loadouts[2], 3);
    const turns: Turn[] = [];

    steer(input, (turn) => {
      turns.push(turn);

      return 'auto';
    });

    expect(turns[0].targetIds).toEqual(['stray-soul', 'stair-goblin']);

    for (const { actorId, targetIds, skillIds } of turns) {
      expect(['traveller', 'elf']).toContain(actorId);
      expect(targetIds.length).toBeGreaterThan(0);
      const taken = loadouts[2].find((member) => member.memberId === actorId)?.skillIds ?? [];

      expect(taken).toEqual(expect.arrayContaining([...skillIds]));
    }

    // Nobody is wounded when the fight opens, so the Elf has nobody to mend yet.
    expect(turns.find(({ actorId }) => actorId === 'elf')?.skillIds).toEqual([]);
    // A strike always has a target, and a guard has one while someone is unguarded.
    expect(turns.find(({ actorId }) => actorId === 'traveller')?.skillIds).toEqual(['steady-guard', 'heavy-strike']);
  });
});
