import { describe, expect, it } from 'vitest';

import type { ExpeditionResult } from '../expedition';

import { combatSnapshot, initialState, sameRoster } from './state';
import { cast, roster, showing, victory } from './state.fixture';

function at(played: number) {
  return combatSnapshot(cast, { ...showing(victory), played });
}

describe('combat snapshot', () => {
  it('shows the unharmed, unprepared party before the combat', () => {
    expect(combatSnapshot(cast, initialState)).toEqual({
      encounterId: null,
      ambush: false,
      ended: null,
      lastAttack: null,
      lastAction: [],
      sinceParty: [],
      standings: [{ id: 'hero', figureId: 'traveller', side: 'party', health: 20, maxHealth: 20 }],
    });
  });

  it('adds the health of the preparation and the enemies of the current encounter', () => {
    expect(at(1)).toMatchObject({
      encounterId: 'rats',
      ambush: true,
      ended: null,
      standings: [
        { id: 'hero', side: 'party', health: 25, maxHealth: 25 },
        { id: 'rat', figureId: 'goblin', side: 'enemy', health: 6, maxHealth: 6 },
      ],
    });
  });

  it('shows the maximum health that the simulation fought with, not the base one', () => {
    // More than the base value and the preparation together, as with equipment or a passive.
    const [started, ...rest] = victory.events;
    const equipped = { ...started, roster: roster(40, ['rat', 9]) };
    const state = showing({ ...victory, events: [equipped, ...rest] });

    expect(combatSnapshot(cast, state).standings).toEqual([
      { id: 'hero', figureId: 'traveller', side: 'party', health: 40, maxHealth: 40 },
    ]);
    expect(combatSnapshot(cast, { ...state, played: 2 }).standings).toEqual([
      { id: 'hero', figureId: 'traveller', side: 'party', health: 22, maxHealth: 40 },
      { id: 'rat', figureId: 'goblin', side: 'enemy', health: 9, maxHealth: 9 },
    ]);
  });

  it('follows the health of each target and the end of the encounter', () => {
    expect(at(4)).toMatchObject({
      ended: null,
      lastAttack: { actorId: 'hero', targetId: 'rat', critical: true },
      standings: [
        { id: 'hero', health: 22 },
        { id: 'rat', health: 0 },
      ],
    });
    expect(at(5).ended).toBe('won');
  });

  it('replaces the enemies and keeps the wounds of the party in the next encounter', () => {
    expect(at(6)).toMatchObject({
      encounterId: 'owls',
      ambush: false,
      ended: null,
      lastAttack: null,
      standings: [
        { id: 'hero', health: 22, maxHealth: 25 },
        { id: 'owl', health: 8 },
      ],
    });
  });

  it('holds the last turn played: the attack alone, until the next one replaces it', () => {
    const [, ratHits, heroHits, , ended, started, lastHit] = victory.events;

    expect(at(1).lastAction).toEqual([]);
    expect(at(2).lastAction).toEqual([ratHits]);
    // The defeat that the attack causes is told by the health, not as an action of its own.
    expect(at(4).lastAction).toEqual([heroHits]);
    // The end of the encounter is no turn, so the last one still stands beside it.
    expect(victory.events[4]).toBe(ended);
    expect(at(5).lastAction).toEqual([heroHits]);
    // Nobody has acted yet in the next encounter.
    expect(victory.events[5]).toBe(started);
    expect(at(6).lastAction).toEqual([]);
    expect(at(7).lastAction).toEqual([lastHit]);
  });

  it('holds a skill with what it causes, a ward with the hit it answers, and a guard alone', () => {
    const events: ExpeditionResult['events'] = [
      { type: 'encounter-started', tick: 0, encounterId: 'rats', ambush: false, roster: roster(25, ['rat', 6]) },
      { type: 'attack', tick: 1, actorId: 'rat', targetId: 'hero', damage: 30, critical: false, targetHealth: 1 },
      { type: 'warded', tick: 1, targetId: 'hero', equipmentId: 'plate' },
      { type: 'skill-used', tick: 2, actorId: 'hero', skillId: 'rest', targetId: 'hero' },
      { type: 'healed', tick: 2, targetId: 'hero', amount: 6, targetHealth: 7 },
      { type: 'skill-used', tick: 3, actorId: 'rat', skillId: 'brace', targetId: 'rat' },
      { type: 'skill-used', tick: 4, actorId: 'hero', skillId: 'cleave', targetId: 'rat' },
      { type: 'attack', tick: 4, actorId: 'hero', targetId: 'rat', damage: 1, critical: false, targetHealth: 5 },
    ];
    const state = showing({ ...victory, events });
    const after = (played: number) => combatSnapshot(cast, { ...state, played });

    expect(after(3)).toMatchObject({ lastAction: events.slice(1, 3), lastAttack: events[1] });
    expect(after(3).standings[0]).toMatchObject({ id: 'hero', health: 1 });
    expect(after(5)).toMatchObject({ lastAction: events.slice(3, 5), lastAttack: events[1] });
    expect(after(5).standings[0]).toMatchObject({ id: 'hero', health: 7 });
    // A guard causes nothing on its tick: the turn is the skill alone, not the attack before it.
    expect(after(6).lastAction).toEqual([events[5]]);
    expect(after(8)).toMatchObject({ lastAction: events.slice(6, 8), lastAttack: events[7] });
  });

  it('holds everything since the party last acted, for a player who chooses the turns', () => {
    const events: ExpeditionResult['events'] = [
      { type: 'encounter-started', tick: 0, encounterId: 'rats', ambush: false, roster: roster(25, ['rat', 6]) },
      { type: 'attack', tick: 1, actorId: 'rat', targetId: 'hero', damage: 3, critical: false, targetHealth: 22 },
      { type: 'skill-used', tick: 2, actorId: 'hero', skillId: 'cleave', targetId: 'rat' },
      { type: 'attack', tick: 2, actorId: 'hero', targetId: 'rat', damage: 2, critical: false, targetHealth: 4 },
      { type: 'skill-used', tick: 3, actorId: 'rat', skillId: 'brace', targetId: 'rat' },
      { type: 'attack', tick: 4, actorId: 'rat', targetId: 'hero', damage: 30, critical: false, targetHealth: 1 },
      { type: 'warded', tick: 4, targetId: 'hero', equipmentId: 'plate' },
      { type: 'attack', tick: 5, actorId: 'hero', targetId: 'rat', damage: 1, critical: false, targetHealth: 3 },
      { type: 'encounter-ended', tick: 6, encounterId: 'rats', outcome: 'won' },
      { type: 'encounter-started', tick: 7, encounterId: 'owls', ambush: false, roster: roster(25, ['owl', 8]) },
    ];
    const since = (played: number) => combatSnapshot(cast, { ...showing({ ...victory, events }), played }).sinceParty;

    expect(since(1)).toEqual([]);
    // The party has not acted yet: what the enemies did before it counts.
    expect(since(2)).toEqual(events.slice(1, 2));
    // The turn of the party opens the list, with what it caused and all that the enemies answered.
    expect(since(4)).toEqual(events.slice(2, 4));
    expect(since(7)).toEqual(events.slice(2, 7));
    expect(since(8)).toEqual(events.slice(7, 8));
    expect(since(9)).toEqual(events.slice(7, 8));
    // A new encounter starts with nothing told.
    expect(since(10)).toEqual([]);
  });

  it('tells whether the rendered combatants are still the current ones', () => {
    const { standings } = at(2);

    expect(sameRoster(['hero', 'rat'], standings)).toBe(true);
    expect(sameRoster(['hero'], standings)).toBe(false);
    // A dropped enemy leaves no id that is new, only one that is gone.
    expect(sameRoster(['hero', 'rat', 'owl'], standings)).toBe(false);
    expect(sameRoster(['hero', 'owl'], standings)).toBe(false);
    expect(sameRoster(['rat', 'hero'], standings)).toBe(false);
  });
});
