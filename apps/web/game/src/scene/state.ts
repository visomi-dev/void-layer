// Pure state of the first scene: which step the player is on, the journey under way and how
// much of the combat has been played back. No DOM, rendering, clock or randomness: the
// current time arrives in the actions that need it.

import { equip } from '../expedition';
import type { CombatEvent, Combatant, ExpeditionInput, ExpeditionResult, PartyLoadout } from '../expedition';
import { canStart, claim, start } from '../expedition/journey';
import type { Journey, JourneyChoice } from '../expedition/journey';

/** `away`: the party has set out and is not back, or is back and has not been received yet. */
export type Step = 'intro' | 'routes' | 'preparation' | 'away' | 'combat' | 'result';

export type SceneState = {
  readonly step: Step;
  readonly routeId: string | null;
  readonly preparationId: string | null;
  /**
   * The expedition that set out: unclaimed while away, claimed from the moment it is received
   * and for as long as its result is shown.
   */
  readonly journey: Journey | null;
  readonly result: ExpeditionResult | null;
  /** Seed that produced `result`, kept so a saved game can compute the same result again. */
  readonly seed: number | null;
  /** Number of combat events already played back. */
  readonly played: number;
  /** Clues gathered so far, in the order they were found. */
  readonly clueIds: readonly string[];
};

export type SceneAction =
  | { readonly type: 'begin' }
  | { readonly type: 'choose-route'; readonly routeId: string }
  /** Sets out at `now`. The outcome is not decided here: it is computed when the party is received. */
  | {
      readonly type: 'depart';
      readonly preparationId: string | null;
      readonly loadout: PartyLoadout;
      readonly seed: number;
      readonly now: number;
    }
  /** Receives the party once it is back. `result` is the expedition simulated from the journey. */
  | { readonly type: 'receive'; readonly now: number; readonly result: ExpeditionResult }
  /** Plays back the next tick of the combat. */
  | { readonly type: 'advance' }
  | { readonly type: 'skip' }
  /** Goes back to the route choice, keeping the gathered clues. */
  | { readonly type: 'return' }
  /** Forgets everything and goes back to the intro. */
  | { readonly type: 'start-over' };

export const initialState: SceneState = {
  step: 'intro',
  routeId: null,
  preparationId: null,
  journey: null,
  result: null,
  seed: null,
  played: 0,
  clueIds: [],
};

/** Events that share a tick belong to one action and are played back together. */
function afterNextTick(events: readonly CombatEvent[], played: number): number {
  const tick = events[played]?.tick;
  let next = played;

  while (next < events.length && events[next].tick === tick) {
    next += 1;
  }

  return next;
}

/** Moves the playback forward and ends the combat once every event has been played. */
function playTo(state: SceneState, played: number): SceneState {
  const { result } = state;

  if (!result || played < result.events.length) {
    return { ...state, played };
  }

  const clueId = result.reward?.clueId;
  const clueIds = clueId === undefined || state.clueIds.includes(clueId) ? state.clueIds : [...state.clueIds, clueId];

  return { ...state, step: 'result', played: result.events.length, clueIds };
}

type ActionOf<Type extends SceneAction['type']> = Extract<SceneAction, { readonly type: Type }>;

/** The party leaves on the chosen route, unless a journey already holds the only place. */
function setOut(state: SceneState, { preparationId, loadout, seed, now }: ActionOf<'depart'>): SceneState {
  if (state.routeId === null || !canStart(state.journey ? [state.journey] : [])) {
    return state;
  }

  const journey = start({ routeId: state.routeId, preparationId, loadout }, seed, now);

  return { ...state, step: 'away', preparationId, journey };
}

/** Claims the journey and starts the combat. Too early, or received already, nothing is due. */
function receive(state: SceneState, { now, result }: ActionOf<'receive'>): SceneState {
  if (!state.journey) {
    return state;
  }

  const { journey, resolved } = claim(state.journey, now);

  // Only the call that resolves the journey plays its combat, so its reward is earned once.
  return resolved ? playTo({ ...state, step: 'combat', journey, seed: journey.seed, result }, 0) : state;
}

const stepsOf: Readonly<Record<SceneAction['type'], readonly Step[]>> = {
  begin: ['intro'],
  'choose-route': ['routes', 'result'],
  depart: ['preparation'],
  receive: ['away'],
  advance: ['combat'],
  skip: ['combat'],
  return: ['preparation', 'result'],
  'start-over': ['routes', 'preparation', 'away', 'combat', 'result'],
};

/** Returns the next state. An action that does not apply to the current step changes nothing. */
export function reduce(state: SceneState, action: SceneAction): SceneState {
  if (!stepsOf[action.type].includes(state.step)) {
    return state;
  }

  const events = state.result?.events ?? [];

  switch (action.type) {
    case 'begin':
    case 'return': {
      return { ...state, step: 'routes', journey: null, result: null, seed: null, played: 0 };
    }
    case 'choose-route': {
      return {
        ...state,
        step: 'preparation',
        routeId: action.routeId,
        journey: null,
        result: null,
        seed: null,
        played: 0,
      };
    }
    case 'depart': {
      return setOut(state, action);
    }
    case 'receive': {
      return receive(state, action);
    }
    case 'advance': {
      return playTo(state, afterNextTick(events, state.played));
    }
    case 'skip': {
      return playTo(state, events.length);
    }
    case 'start-over': {
      return initialState;
    }
  }
}

type AttackEvent = Extract<CombatEvent, { type: 'attack' }>;

/** What a combatant does on its turn, and what follows from it on the same tick. */
export type ActionEvent = Extract<CombatEvent, { type: 'attack' | 'healed' | 'skill-used' | 'warded' }>;

/** The attack among the events that `after` played back beyond `before`, if there is one. */
export function attackPlayed(before: SceneState, after: SceneState): AttackEvent | null {
  const from = before.result === after.result ? before.played : 0;
  const played = after.result?.events.slice(from, after.played) ?? [];

  return played.find((event): event is AttackEvent => event.type === 'attack') ?? null;
}

export type Standing = {
  readonly id: string;
  readonly figureId: string;
  readonly side: 'enemy' | 'party';
  readonly health: number;
  readonly maxHealth: number;
};

/** What the stage and the text show for the part of the combat played back so far. */
export type CombatSnapshot = {
  readonly encounterId: string | null;
  readonly ambush: boolean;
  /** Set once the current encounter is over. */
  readonly ended: 'lost' | 'won' | null;
  /** The party first, then the enemies of the current encounter. */
  readonly standings: readonly Standing[];
  readonly lastAttack: AttackEvent | null;
  /**
   * Every event of the last turn played in the current encounter, in order: a skill with the
   * attack or the healing it causes, an attack with the ward that answers it, or one of them
   * alone. Empty until someone acts.
   */
  readonly lastAction: readonly ActionEvent[];
};

/** Whether the rendered combatants are exactly these standings, in the same order. */
export function sameRoster(renderedIds: readonly string[], standings: readonly Standing[]): boolean {
  return renderedIds.length === standings.length && standings.every(({ id }, index) => id === renderedIds[index]);
}

/** The chapter, the party before it takes anything, and the skills and items it may take. */
export type Cast = Pick<ExpeditionInput, 'chapter' | 'equipment' | 'party' | 'skills'>;

/** The expedition that a journey stands for: its choices and seed, fought with the loadout it took. */
export function expeditionOf(cast: Cast, journey: JourneyChoice & { readonly seed: number }): ExpeditionInput {
  const { routeId, preparationId, loadout, seed } = journey;

  return { ...cast, party: equip(cast.party, loadout), routeId, preparationId, seed };
}

type EncounterStarted = Extract<CombatEvent, { type: 'encounter-started' }>;

/** The roster holds the maximum health that the simulation fought with; without one, the base value. */
function standing(combatant: Combatant, side: Standing['side'], roster: EncounterStarted['roster'] = []): Standing {
  const maxHealth = roster.find(({ id }) => id === combatant.id)?.maxHealth ?? combatant.maxHealth;

  return { id: combatant.id, figureId: combatant.figureId, side, health: maxHealth, maxHealth };
}

const actionTypes: readonly string[] = ['attack', 'healed', 'skill-used', 'warded'] satisfies ActionEvent['type'][];

function isAction(event: CombatEvent): event is ActionEvent {
  return actionTypes.includes(event.type);
}

/** Before the first encounter, and at the start of each one: nobody has acted yet. */
const idle: Omit<CombatSnapshot, 'standings'> = {
  encounterId: null,
  ambush: false,
  ended: null,
  lastAttack: null,
  lastAction: [],
};

export function combatSnapshot(cast: Cast, state: SceneState): CombatSnapshot {
  // Outside the combat the party is shown as it would set out: unprepared and unharmed.
  // In the combat it has, from before the first event is played, the health it sets out with.
  const first = state.result?.events.find((event): event is EncounterStarted => event.type === 'encounter-started');
  let party = cast.party.map((member) => standing(member, 'party', first?.roster));
  let enemies: Standing[] = [];
  let snapshot = idle;
  const setHealth = (event: { readonly targetId: string; readonly targetHealth: number }) => (target: Standing) =>
    target.id === event.targetId ? { ...target, health: event.targetHealth } : target;

  for (const event of state.result?.events.slice(0, state.played) ?? []) {
    if (isAction(event)) {
      // One turn is one tick, so an event on another tick starts the next turn.
      const sameTurn = snapshot.lastAction[0]?.tick === event.tick;

      snapshot = { ...snapshot, lastAction: sameTurn ? [...snapshot.lastAction, event] : [event] };
    }

    if (event.type === 'encounter-started') {
      const encounter = cast.chapter.encounters.find(({ id }) => id === event.encounterId);

      enemies = (encounter?.enemies ?? []).map((enemy) => standing(enemy, 'enemy', event.roster));
      snapshot = { ...idle, encounterId: event.encounterId, ambush: event.ambush };
    } else if (event.type === 'attack') {
      party = party.map(setHealth(event));
      enemies = enemies.map(setHealth(event));
      snapshot = { ...snapshot, lastAttack: event };
    } else if (event.type === 'healed') {
      party = party.map(setHealth(event));
      enemies = enemies.map(setHealth(event));
    } else if (event.type === 'encounter-ended') {
      snapshot = { ...snapshot, ended: event.outcome };
    }
  }

  return { ...snapshot, standings: [...party, ...enemies] };
}
