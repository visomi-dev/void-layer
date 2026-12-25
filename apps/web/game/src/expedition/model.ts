// Shared contract between the expedition simulation and the scene that plays it back.
// The simulation is pure: no rendering, network, clock or locale. Player-facing text
// is resolved by the scene from these stable identifiers.

export type CombatStats = {
  readonly maxHealth: number;
  readonly attack: number;
  readonly defense: number;
  /** Higher acts first within a round. */
  readonly speed: number;
};

export type Equipment = {
  readonly id: string;
  /** Added to the stats of whoever carries it. Every number is finite. */
  readonly bonus: Partial<CombatStats>;
  /**
   * Spent on the first hit that would defeat the carrier, which is left at 1 health instead.
   * Once per expedition for each such item carried.
   */
  readonly ward?: boolean;
};

/** How a strike picks its target. Ties on health fall back to the id. */
export type SkillTarget = 'random' | 'lowest-health';

/**
 * A closed set of skill kinds. A passive always applies; the others replace the basic
 * attack of a turn and then rest for `cooldown` ticks, a whole number of at least 1.
 * Every number is finite, and an input with a number outside its range is rejected.
 */
export type Skill =
  | { readonly id: string; readonly kind: 'passive'; readonly bonus: Partial<CombatStats> }
  | {
      readonly id: string;
      readonly kind: 'strike';
      readonly cooldown: number;
      /** Multiplies the attack of the actor for this hit. Above 0. */
      readonly multiplier: number;
      readonly target: SkillTarget;
    }
  | {
      readonly id: string;
      readonly kind: 'guard';
      readonly cooldown: number;
      /**
       * Share taken off the next hit on the unguarded ally with the lowest health: above 0, up
       * to 1. Zero is not allowed, so that a guard of nothing cannot pass for no guard at all.
       */
      readonly reduction: number;
    }
  | {
      readonly id: string;
      readonly kind: 'heal';
      readonly cooldown: number;
      /** Health restored to the wounded ally with the lowest health, up to its maximum. Above 0. */
      readonly amount: number;
    };

export type Combatant = {
  readonly id: string;
  /** Key of the figure in the character layer, e.g. `traveller` or `bell-ringer`. */
  readonly figureId: string;
  /** Tried in this order on each turn; the first one that is ready and useful is used. */
  readonly skillIds?: readonly string[];
  readonly equipmentIds?: readonly string[];
} & CombatStats;

export type Preparation = {
  readonly id: string;
  /** Added to every party member before the first encounter. */
  readonly bonus: Partial<CombatStats>;
};

export type Encounter = {
  readonly id: string;
  readonly enemies: readonly Combatant[];
};

export type Reward = {
  readonly itemId: string;
  /** Clue that unlocks the next story fragment and decision. */
  readonly clueId: string;
};

export type Route = {
  readonly id: string;
  readonly encounterIds: readonly string[];
  /** Multiplies enemy attack; 1 is neutral. */
  readonly danger: number;
  /** Chance from 0 to 1 that the party strikes first unseen in each encounter. */
  readonly ambushChance: number;
  readonly reward: Reward;
};

export type Chapter = {
  readonly id: string;
  readonly routes: readonly Route[];
  readonly preparations: readonly Preparation[];
  readonly encounters: readonly Encounter[];
  /**
   * The encounter that closes the chapter, if it has one. It is the last encounter of every
   * route that holds it, so winning such a route is winning it. See `isChapterComplete`.
   */
  readonly finalEncounterId?: string;
};

export type ExpeditionInput = {
  readonly chapter: Chapter;
  readonly routeId: string;
  readonly preparationId: string | null;
  readonly party: readonly Combatant[];
  /** Every skill and item that the party or an enemy on the route refers to. */
  readonly skills?: readonly Skill[];
  readonly equipment?: readonly Equipment[];
  /** Unsigned 32-bit integer. The same input and seed always give the same result. */
  readonly seed: number;
};

export type CombatEvent =
  | {
      readonly type: 'encounter-started';
      readonly tick: number;
      readonly encounterId: string;
      readonly ambush: boolean;
      /**
       * The party and then the enemies of the encounter, each with its maximum health once
       * preparation, equipment and passives are counted.
       */
      readonly roster: readonly { readonly id: string; readonly maxHealth: number }[];
    }
  | {
      readonly type: 'attack';
      readonly tick: number;
      readonly actorId: string;
      readonly targetId: string;
      readonly damage: number;
      readonly critical: boolean;
      readonly targetHealth: number;
    }
  | { readonly type: 'defeated'; readonly tick: number; readonly combatantId: string }
  /** Precedes, on the same tick, the `attack` or `healed` it causes; a guard causes neither. */
  | {
      readonly type: 'skill-used';
      readonly tick: number;
      readonly actorId: string;
      readonly skillId: string;
      readonly targetId: string;
    }
  | {
      readonly type: 'healed';
      readonly tick: number;
      readonly targetId: string;
      readonly amount: number;
      readonly targetHealth: number;
    }
  /**
   * Follows, on the same tick, the `attack` it answers. That attack keeps the damage of the blow
   * as it was struck, and its `targetHealth` is the 1 that the ward left.
   */
  | { readonly type: 'warded'; readonly tick: number; readonly targetId: string; readonly equipmentId: string }
  | {
      readonly type: 'encounter-ended';
      readonly tick: number;
      readonly encounterId: string;
      readonly outcome: 'won' | 'lost';
    };

/** Why the expedition ended the way it did. The scene maps each one to a sentence. */
export type OutcomeReason =
  | 'ambush-succeeded'
  | 'preparation-held'
  | 'party-outlasted'
  | 'route-too-dangerous'
  | 'party-overwhelmed'
  | 'unprepared';

export type ExpeditionResult = {
  readonly outcome: 'victory' | 'defeat';
  /** At least one entry. */
  readonly reasons: readonly OutcomeReason[];
  /** Ordered by tick. One tick is one action; playback speed belongs to the scene. */
  readonly events: readonly CombatEvent[];
  readonly reward: Reward | null;
  readonly survivorIds: readonly string[];
  readonly ticks: number;
};

export type SimulateExpedition = (input: ExpeditionInput) => ExpeditionResult;

/**
 * What was chosen for one turn of a party member. The record of an expedition holds one entry
 * for each such turn, in the order they came:
 * - `'auto'`: the member acted by itself, as it does in an expedition nobody steers.
 * - `attack`: a basic attack on the enemy the player picked.
 * - `skill`: one of the skills of the member, which finds its target by its own rule.
 *
 * `actorId` names whose turn the player believed it was; a record that disagrees with the
 * battle it is replayed on is refused. Plain data that survives JSON unchanged.
 */
export type Decision =
  | 'auto'
  | { readonly actorId: string; readonly action: 'attack'; readonly targetId: string }
  | { readonly actorId: string; readonly action: 'skill'; readonly skillId: string };

/** The turn of a party member that a battle waits on, and what may be chosen for it. */
export type Turn = {
  readonly tick: number;
  readonly actorId: string;
  /** The enemies still standing, in the order of the encounter. */
  readonly targetIds: readonly string[];
  /** The skills of the actor that are rested and have someone to act on, in its own order. */
  readonly skillIds: readonly string[];
};

/**
 * An expedition played as far as its decisions reach: either it waits on the turn of a party
 * member, or it is over and has its result.
 */
export type Battle = {
  /** Everything that happened so far, ordered by tick. The whole expedition once it is over. */
  readonly events: readonly CombatEvent[];
} & ({ readonly turn: Turn; readonly result: null } | { readonly turn: null; readonly result: ExpeditionResult });
