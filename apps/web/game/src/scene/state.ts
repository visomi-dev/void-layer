// Pure state of the first scene: which step the player is on, the journey under way, its battle
// as far as it was decided and how much of it has been played back. No DOM, rendering, clock or
// randomness: the current time arrives in the actions that need it.
//
// The battle is never the source of truth. It is computed from the journey (choices, loadout,
// seed and decisions) every time the record changes, so the two cannot disagree.

import { equip, playExpedition } from '../expedition';
import type { Battle, CombatEvent, Combatant, Decision, ExpeditionInput, PartyLoadout, Turn } from '../expedition';
import { canStart, claim, decide, start } from '../expedition/journey';
import type { Journey, JourneyChoice } from '../expedition/journey';

export type Step = 'intro' | 'routes' | 'preparation' | 'combat' | 'result';

/** Who decides the turns of the party: the party itself, or the player. */
export type Mode = 'auto' | 'manual';

/** PROVISIONAL values of the battle as it is played on screen. Change them here only. */
export const battleConfig = {
  /** How a battle starts after setting out. The player may switch at any turn. */
  startingMode: 'auto',
  /**
   * How a battle found under way is taken up again, on reopening the game or when another tab
   * moved it on: it waits on the turn it was left at until the player acts or hands it back.
   */
  resumedMode: 'manual',
  /** How long each action stays on screen before the next one is played. */
  tickMs: 300,
} as const satisfies { readonly startingMode: Mode; readonly resumedMode: Mode; readonly tickMs: number };

export type SceneState = {
  readonly step: Step;
  readonly routeId: string | null;
  readonly preparationId: string | null;
  /**
   * The expedition that set out: unclaimed while its battle waits on a turn, claimed from the
   * moment the battle is over and for as long as its result is shown.
   */
  readonly journey: Journey | null;
  /** The battle of the journey as far as its decisions reach; `null` outside combat and result. */
  readonly battle: Battle | null;
  /** Seed that produced the battle, kept so a saved game can compute the same result again. */
  readonly seed: number | null;
  /** Number of combat events already played back. */
  readonly played: number;
  readonly mode: Mode;
  /** Clues gathered so far, in the order they were found. */
  readonly clueIds: readonly string[];
};

export type SceneAction =
  | { readonly type: 'begin' }
  | { readonly type: 'choose-route'; readonly routeId: string }
  /** Sets out at `now` and meets the first encounter at once: there is no wait. */
  | {
      readonly type: 'depart';
      readonly preparationId: string | null;
      readonly loadout: PartyLoadout;
      readonly seed: number;
      readonly now: number;
    }
  /**
   * Plays back the next tick of the battle. In automatic mode, once everything decided has
   * been played, the party member whose turn it is acts by itself first.
   */
  | { readonly type: 'advance'; readonly now: number }
  /** What the player chose for the turn the battle waits on. Refused when the turn does not offer it. */
  | { readonly type: 'decide'; readonly decision: Exclude<Decision, 'auto'>; readonly now: number }
  | { readonly type: 'set-mode'; readonly mode: Mode }
  /** Leaves the rest of the battle to the party and shows its outcome. */
  | { readonly type: 'skip'; readonly now: number }
  /** Goes back to the route choice, keeping the gathered clues. */
  | { readonly type: 'return' }
  /** Forgets everything and goes back to the intro. */
  | { readonly type: 'start-over' };

export const initialState: SceneState = {
  step: 'intro',
  routeId: null,
  preparationId: null,
  journey: null,
  battle: null,
  seed: null,
  played: 0,
  mode: battleConfig.startingMode,
  clueIds: [],
};

/** The chapter, the party before it takes anything, and the skills and items it may take. */
export type Cast = Pick<ExpeditionInput, 'chapter' | 'equipment' | 'party' | 'skills'>;

/** The expedition that a journey stands for: its choices and seed, fought with the loadout it took. */
export function expeditionOf(cast: Cast, journey: JourneyChoice & { readonly seed: number }): ExpeditionInput {
  const { routeId, preparationId, loadout, seed } = journey;

  return { ...cast, party: equip(cast.party, loadout), routeId, preparationId, seed };
}

/**
 * The battle that a journey records. Unclaimed, it waits on the turn after its last decision;
 * claimed, it went on by itself from there to its end. Throws on a record that tells no battle:
 * a decision its turn did not offer, or an unclaimed journey whose battle is already over.
 */
export function battleOf(cast: Cast, journey: Journey): Battle {
  const claimed = journey.claimedAt !== null;
  const battle = playExpedition(expeditionOf(cast, journey), journey.decisions, claimed);

  if (battle.result && !claimed) {
    throw new Error('Unclaimed journey with a finished battle');
  }

  return battle;
}

/**
 * The journey once the turns it records are fought, with its battle. A battle that those turns
 * end claims the journey at `now`, in the same step, so its outcome is due once. That also holds
 * for a battle that ends before the party has a turn: there is nothing for it to wait on.
 */
export function fightOn(cast: Cast, journey: Journey, now: number): { journey: Journey; battle: Battle } {
  const battle = playExpedition(expeditionOf(cast, journey), journey.decisions, false);

  return { journey: battle.result ? claim(journey, now).journey : journey, battle };
}

/** Events that share a tick belong to one action and are played back together. */
function afterNextTick(events: readonly CombatEvent[], played: number): number {
  const tick = events[played]?.tick;
  let next = played;

  while (next < events.length && events[next].tick === tick) {
    next += 1;
  }

  return next;
}

/** Moves the playback forward and ends the combat once every event of a finished battle has been played. */
function playTo(state: SceneState, played: number): SceneState {
  const { battle } = state;

  if (!battle?.result || played < battle.events.length) {
    return { ...state, played };
  }

  const clueId = battle.result.reward?.clueId;
  const clueIds = clueId === undefined || state.clueIds.includes(clueId) ? state.clueIds : [...state.clueIds, clueId];

  return { ...state, step: 'result', played: battle.events.length, clueIds };
}

/**
 * A combat whose journey is claimed is decided, and only its playback is left: this is the
 * state at the end of it, with the clue it earned. Any other state is returned as it came.
 */
export function settle(state: SceneState): SceneState {
  return state.step === 'combat' && state.battle?.result ? playTo(state, state.battle.events.length) : state;
}

type ActionOf<Type extends SceneAction['type']> = Extract<SceneAction, { readonly type: Type }>;

/** The party leaves on the chosen route and meets its first encounter, unless a journey holds the only place. */
function setOut(state: SceneState, { preparationId, loadout, seed, now }: ActionOf<'depart'>, cast: Cast): SceneState {
  if (state.routeId === null || !canStart(state.journey ? [state.journey] : [])) {
    return state;
  }

  const set = fightOn(cast, start({ routeId: state.routeId, preparationId, loadout }, seed, now), now);

  return {
    ...state,
    ...set,
    step: 'combat',
    preparationId,
    seed,
    played: 0,
    mode: battleConfig.startingMode,
  };
}

/**
 * Records one more decision and fights on to the next turn of the party. The decision that
 * ends the battle also claims the journey, in the same state, so the outcome is due once.
 * A decision that the turn does not offer changes nothing.
 */
function record(state: SceneState, decision: Decision, now: number, cast: Cast): SceneState {
  if (!state.journey || !state.battle?.turn || state.played < state.battle.events.length) {
    return state;
  }

  try {
    const fought = fightOn(cast, decide(state.journey, decision), now);

    // The action just decided is shown at once.
    return playTo({ ...state, ...fought }, afterNextTick(fought.battle.events, state.played));
  } catch {
    return state;
  }
}

/** The rest of the battle is left to the party: the journey is claimed and its outcome shown. */
function finish(state: SceneState, now: number, cast: Cast): SceneState {
  if (!state.journey) {
    return state;
  }

  const { journey } = claim(state.journey, now);

  return settle({ ...state, journey, battle: battleOf(cast, journey) });
}

/**
 * Plays back the next tick. Once everything decided is on screen, a party that fights by itself
 * takes its turn first; in the hands of the player the battle waits instead.
 */
function advance(state: SceneState, now: number, cast: Cast): SceneState {
  const events = state.battle?.events ?? [];

  if (state.played < events.length) {
    return playTo(state, afterNextTick(events, state.played));
  }

  return state.mode === 'auto' ? record(state, 'auto', now, cast) : state;
}

const stepsOf: Readonly<Record<SceneAction['type'], readonly Step[]>> = {
  begin: ['intro'],
  'choose-route': ['routes', 'result'],
  depart: ['preparation'],
  advance: ['combat'],
  decide: ['combat'],
  'set-mode': ['combat'],
  skip: ['combat'],
  return: ['preparation', 'result'],
  'start-over': ['routes', 'preparation', 'combat', 'result'],
};

/**
 * Returns the next state. An action that does not apply to the current step changes nothing.
 * `cast` is what the battles are fought with; the journey records only the choices.
 */
export function reduce(state: SceneState, action: SceneAction, cast: Cast): SceneState {
  if (!stepsOf[action.type].includes(state.step)) {
    return state;
  }

  switch (action.type) {
    case 'begin':
    case 'return': {
      return { ...state, step: 'routes', journey: null, battle: null, seed: null, played: 0 };
    }
    case 'choose-route': {
      return {
        ...state,
        step: 'preparation',
        routeId: action.routeId,
        journey: null,
        battle: null,
        seed: null,
        played: 0,
      };
    }
    case 'depart': {
      return setOut(state, action, cast);
    }
    case 'advance': {
      return advance(state, action.now, cast);
    }
    case 'decide': {
      return state.mode === 'manual' ? record(state, action.decision, action.now, cast) : state;
    }
    case 'set-mode': {
      return { ...state, mode: action.mode };
    }
    case 'skip': {
      return finish(state, action.now, cast);
    }
    case 'start-over': {
      return initialState;
    }
  }
}

/**
 * The turn that waits for the player: the battle is in their hands, and everything decided so
 * far has been played back. `null` while the party fights by itself or the playback is behind.
 */
export function turnToChoose(state: SceneState): Turn | null {
  const { battle } = state;

  return state.step === 'combat' && state.mode === 'manual' && battle?.turn && state.played === battle.events.length
    ? battle.turn
    : null;
}

/** Whether the combat goes on by itself: something is left to play back, or the party acts alone. */
export function isPlaying(state: SceneState): boolean {
  const { battle } = state;

  return state.step === 'combat' && battle !== null && (state.played < battle.events.length || state.mode === 'auto');
}

type AttackEvent = Extract<CombatEvent, { type: 'attack' }>;

/** What a combatant does on its turn, and what follows from it on the same tick. */
export type ActionEvent = Extract<CombatEvent, { type: 'attack' | 'healed' | 'skill-used' | 'warded' }>;

/** The attack among the events that `after` played back beyond `before`, if there is one. */
export function attackPlayed(before: SceneState, after: SceneState): AttackEvent | null {
  // A battle only ever gains events, so within a combat the playback continues from where it was.
  const from = before.step === 'combat' ? before.played : 0;
  const played = after.battle?.events.slice(from, after.played) ?? [];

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
  /**
   * Every event since the party last acted in the current encounter, that action included: what
   * a player who chooses the turns has not been told yet when the next one comes.
   */
  readonly sinceParty: readonly ActionEvent[];
};

/** Whether the rendered combatants are exactly these standings, in the same order. */
export function sameRoster(renderedIds: readonly string[], standings: readonly Standing[]): boolean {
  return renderedIds.length === standings.length && standings.every(({ id }, index) => id === renderedIds[index]);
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
  sinceParty: [],
};

/** The last turn and the actions since the party last acted, once `event` has been played. */
function withAction(
  cast: Cast,
  { lastAction, sinceParty }: Pick<CombatSnapshot, 'lastAction' | 'sinceParty'>,
  event: ActionEvent,
): Pick<CombatSnapshot, 'lastAction' | 'sinceParty'> {
  // One turn is one tick, so an event on another tick starts the next turn.
  const sameTurn = lastAction[0]?.tick === event.tick;
  // A turn opens with what its actor does, so the first event of a tick names whose turn it is.
  const partyTurn = !sameTurn && 'actorId' in event && cast.party.some(({ id }) => id === event.actorId);

  return {
    lastAction: sameTurn ? [...lastAction, event] : [event],
    sinceParty: partyTurn ? [event] : [...sinceParty, event],
  };
}

export function combatSnapshot(cast: Cast, state: SceneState): CombatSnapshot {
  // Outside the combat the party is shown as it would set out: unprepared and unharmed.
  // In the combat it has, from before the first event is played, the health it sets out with.
  const first = state.battle?.events.find((event): event is EncounterStarted => event.type === 'encounter-started');
  let party = cast.party.map((member) => standing(member, 'party', first?.roster));
  let enemies: Standing[] = [];
  let snapshot = idle;
  const setHealth = (event: { readonly targetId: string; readonly targetHealth: number }) => (target: Standing) =>
    target.id === event.targetId ? { ...target, health: event.targetHealth } : target;

  for (const event of state.battle?.events.slice(0, state.played) ?? []) {
    if (isAction(event)) {
      snapshot = { ...snapshot, ...withAction(cast, snapshot, event) };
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
