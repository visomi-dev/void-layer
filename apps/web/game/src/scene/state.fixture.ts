// What the specs of the scene state share: a small synthetic chapter, two battles written out
// event by event and the actions that lead to a combat. Nothing of it ships.

import { simulateExpedition } from '../expedition';
import type { Chapter, Combatant, ExpeditionResult, Skill } from '../expedition';

import { expeditionOf, initialState, isPlaying, reduce } from './state';
import type { SceneAction, SceneState } from './state';

export const hero: Combatant = { id: 'hero', figureId: 'traveller', maxHealth: 20, attack: 5, defense: 1, speed: 5 };
export const rat: Combatant = { id: 'rat', figureId: 'goblin', maxHealth: 6, attack: 3, defense: 0, speed: 4 };
export const owl: Combatant = { id: 'owl', figureId: 'soul', maxHealth: 8, attack: 3, defense: 0, speed: 4 };
export const chapter: Chapter = {
  id: 'test',
  routes: [
    {
      id: 'low',
      encounterIds: ['rats', 'owls'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'coin', clueId: 'mark' },
    },
    { id: 'high', encounterIds: ['owls'], danger: 2, ambushChance: 0, reward: { itemId: 'key', clueId: 'door' } },
  ],
  preparations: [{ id: 'rest', bonus: { maxHealth: 5 } }],
  encounters: [
    { id: 'rats', enemies: [rat] },
    { id: 'owls', enemies: [owl] },
  ],
};
export const skills: readonly Skill[] = [
  { id: 'cleave', kind: 'strike', cooldown: 3, multiplier: 2, target: 'lowest-health' },
];
export const cast = { chapter, party: [hero], skills };

export function roster(heroMaxHealth: number, [enemyId, enemyMaxHealth]: readonly [string, number]) {
  return [
    { id: 'hero', maxHealth: heroMaxHealth },
    { id: enemyId, maxHealth: enemyMaxHealth },
  ];
}

export const victory: ExpeditionResult = {
  outcome: 'victory',
  reasons: ['preparation-held'],
  events: [
    { type: 'encounter-started', tick: 0, encounterId: 'rats', ambush: true, roster: roster(25, ['rat', 6]) },
    { type: 'attack', tick: 1, actorId: 'rat', targetId: 'hero', damage: 3, critical: false, targetHealth: 22 },
    { type: 'attack', tick: 2, actorId: 'hero', targetId: 'rat', damage: 6, critical: true, targetHealth: 0 },
    { type: 'defeated', tick: 2, combatantId: 'rat' },
    { type: 'encounter-ended', tick: 3, encounterId: 'rats', outcome: 'won' },
    { type: 'encounter-started', tick: 4, encounterId: 'owls', ambush: false, roster: roster(25, ['owl', 8]) },
    { type: 'attack', tick: 5, actorId: 'hero', targetId: 'owl', damage: 8, critical: false, targetHealth: 0 },
    { type: 'defeated', tick: 5, combatantId: 'owl' },
    { type: 'encounter-ended', tick: 6, encounterId: 'owls', outcome: 'won' },
  ],
  reward: { itemId: 'coin', clueId: 'mark' },
  survivorIds: ['hero'],
  ticks: 7,
};
export const defeat: ExpeditionResult = {
  outcome: 'defeat',
  reasons: ['unprepared'],
  events: [
    { type: 'encounter-started', tick: 0, encounterId: 'owls', ambush: false, roster: roster(20, ['owl', 8]) },
    { type: 'attack', tick: 1, actorId: 'owl', targetId: 'hero', damage: 20, critical: false, targetHealth: 0 },
    { type: 'defeated', tick: 1, combatantId: 'hero' },
    { type: 'encounter-ended', tick: 2, encounterId: 'owls', outcome: 'lost' },
  ],
  reward: null,
  survivorIds: [],
  ticks: 3,
};

export function play(actions: readonly SceneAction[], from: SceneState = initialState) {
  return actions.reduce((state, action) => reduce(state, action, cast), from);
}

export const SET_OUT = 1_000_000;
export const LATER = SET_OUT + 60_000;
export const journey = {
  routeId: 'low',
  preparationId: 'rest',
  loadout: [],
  seed: 7,
  startedAt: SET_OUT,
  decisions: [],
  claimedAt: null,
};
/** Up to the start of the combat: the party sets out and meets the first encounter at once. */
export const depart: readonly SceneAction[] = [
  { type: 'begin' },
  { type: 'choose-route', routeId: 'low' },
  { type: 'depart', preparationId: 'rest', loadout: [], seed: 7, now: SET_OUT },
];
export const advance: SceneAction = { type: 'advance', now: LATER };
export const skip: SceneAction = { type: 'skip', now: LATER };
export const takeControl: SceneAction = { type: 'set-mode', mode: 'manual' };
/** The expedition of `journey` when nobody steers it. */
export const unsteered = simulateExpedition(expeditionOf(cast, journey));

export function strike(targetId: string): SceneAction {
  return { type: 'decide', decision: { actorId: 'hero', action: 'attack', targetId }, now: LATER };
}

/** Advances until the combat stops moving by itself or ends. */
export function run(from: SceneState) {
  let state = from;

  while (isPlaying(state)) {
    state = reduce(state, advance, cast);
  }

  return state;
}

/** A combat that shows a battle fought elsewhere, with nothing played back yet. */
export function showing(result: ExpeditionResult): SceneState {
  return {
    ...play(depart),
    journey: { ...journey, claimedAt: LATER },
    battle: { events: result.events, turn: null, result },
  };
}
