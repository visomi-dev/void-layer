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

export type Combatant = {
  readonly id: string;
  /** Key of the figure in the character layer, e.g. `traveller` or `bell-ringer`. */
  readonly figureId: string;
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
};

export type ExpeditionInput = {
  readonly chapter: Chapter;
  readonly routeId: string;
  readonly preparationId: string | null;
  readonly party: readonly Combatant[];
  /** Unsigned 32-bit integer. The same input and seed always give the same result. */
  readonly seed: number;
};

export type CombatEvent =
  | {
      readonly type: 'encounter-started';
      readonly tick: number;
      readonly encounterId: string;
      readonly ambush: boolean;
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
