import { CONTENT_REVISION, equipment, firstScene, skills, startingParty } from '../content/first-scene';
import { simulateExpedition } from '../expedition';
import type { Decision } from '../expedition';
import { battleConfig, initialState, isPlaying, reduce, turnToChoose } from '../scene/state';
import type { SceneAction, SceneState } from '../scene/state';

import { decode } from './codec';

export const cast = { chapter: firstScene, party: startingParty, skills, equipment };
// With this seed the party wins the safe route after the first preparation.
export const seed = 2;
export const safe = { routeId: 'ash-stair', preparationId: 'bind-wounds' };
export const result = simulateExpedition({ ...cast, ...safe, seed });
export const SET_OUT = 1_000_000;
export const BACK = SET_OUT + 60_000;
export const unclaimed = { ...safe, loadout: [], seed, startedAt: SET_OUT, decisions: [], claimedAt: null };
export const claimed = { ...unclaimed, claimedAt: BACK };
/** Up to the combat: the party sets out and its battle waits on the first turn. */
export const toCombat: readonly SceneAction[] = [
  { type: 'begin' },
  { type: 'choose-route', routeId: safe.routeId },
  { type: 'depart', preparationId: safe.preparationId, loadout: [], seed, now: SET_OUT },
];
export const advance: SceneAction = { type: 'advance', now: BACK };
export const skip: SceneAction = { type: 'skip', now: BACK };
export const takeControl: SceneAction = { type: 'set-mode', mode: 'manual' };
export const envelope = {
  version: 4,
  contentRevision: CONTENT_REVISION,
  chapterId: 'arrival',
  step: 'result',
  routeId: 'ash-stair',
  preparationId: 'bind-wounds',
  seed,
  journey: claimed,
  clueIds: ['rope-burns'],
};
export const combatEnvelope = { ...envelope, step: 'combat', seed: null, journey: unclaimed, clueIds: [] };
/** A result as version 1 stored it: decided on setting out, with no journey. */
const { journey: _journey, ...withoutJourney } = envelope;

export { withoutJourney };

export const previousEnvelope = { ...withoutJourney, version: 1 };
/** A journey as version 3 stored it: with the wait it took and no decisions. */
export const timed = { ...safe, loadout: [], seed, startedAt: SET_OUT, durationMs: 1_800_000, claimedAt: null };

export function play(actions: readonly SceneAction[], from: SceneState = initialState) {
  return actions.reduce((state, action) => reduce(state, action, cast), from);
}

/** A combat as a reopened game shows it: all of it on screen, and the turn in the hands of the player. */
export function reopened(state: SceneState): SceneState {
  return { ...state, played: state.battle?.events.length ?? 0, mode: battleConfig.resumedMode };
}

/** Advances until the combat stops moving by itself or ends. */
export function run(from: SceneState) {
  let state = from;

  while (isPlaying(state)) {
    state = reduce(state, advance, cast);
  }

  return state;
}

/** Takes control and attacks the first enemy standing on each of the next `turns` turns, or until the battle ends. */
export function steer(from: SceneState, turns: number) {
  let state = run(reduce(from, takeControl, cast));

  for (let count = 0; count < turns; count += 1) {
    const turn = turnToChoose(state);

    if (!turn) {
      break;
    }

    const decision: Decision = { actorId: turn.actorId, action: 'attack', targetId: turn.targetIds[0] };

    state = run(reduce(state, { type: 'decide', decision, now: BACK }, cast));
  }

  return state;
}

/** A result as a reopened game shows it: who fought the battle is not kept once it is over. */
export function settled(state: SceneState): SceneState {
  return { ...state, mode: initialState.mode };
}

export function decodeFields(fields: object) {
  return decode(cast, JSON.stringify(fields));
}

/** A stored attack, as plain fields. */
export function attackOf(actorId: string, targetId: string) {
  return { actorId, action: 'attack', targetId };
}

/** A save on its battle with these decisions stored. */
export function withDecisions(decisions: unknown, journey: object = unclaimed) {
  return { ...combatEnvelope, journey: { ...journey, decisions } };
}
