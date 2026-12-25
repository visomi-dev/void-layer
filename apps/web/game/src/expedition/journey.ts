// An expedition as a record: it sets out at one moment, is fought turn by turn and is resolved
// exactly once. Pure: the caller passes the current time in, and nothing here reads a clock.
//
// A journey stores what decides its outcome (the choices, the loadout, the seed and what was
// decided on each turn of the party), not the outcome: `playExpedition` computes it again from
// the record plus the same simulation inputs (content, party and catalogs), however long the
// game was closed and on any device or server.
//
// Time. A journey has no duration and never expires: closed, it stays as it was left until the
// player comes back. `startedAt` and `claimedAt` come from the device and are used as supplied;
// nothing here detects a clock that was changed, and nothing here depends on one. Times are
// non-negative safe integers; anything else is rejected.

import type { Decision } from './model';
import { isPartyLoadout } from './party-loadout';
import type { PartyLoadout } from './party-loadout';

export type JourneyConfig = {
  readonly maxConcurrent: number;
};

/**
 * PROVISIONAL values, placeholders until the author decides them. Change them here only.
 *
 * PROVISIONAL rule, kept in this one place: the time spent away earns nothing. A journey is
 * worth the same whether it is finished at once or after a year. `startedAt` is recorded all
 * the same, so that the time away can be computed (`now - startedAt`) once it is to count.
 */
export const journeyConfig: JourneyConfig = {
  /** Journeys that may be under way, and not yet claimed, at the same time. */
  maxConcurrent: 1,
};

export type JourneyChoice = {
  readonly routeId: string;
  readonly preparationId: string | null;
  /** What each member took. It is part of what was chosen at departure, so the outcome depends on it. */
  readonly loadout: PartyLoadout;
};

/** Plain data that survives JSON unchanged. Times are milliseconds since the epoch. */
export type Journey = JourneyChoice & {
  /** Unsigned 32-bit integer, as `simulateExpedition` takes it. */
  readonly seed: number;
  /** When the party set out. Nothing depends on it yet; see `journeyConfig`. */
  readonly startedAt: number;
  /**
   * One entry for each turn of a party member played so far, in order. An unclaimed journey
   * waits on the turn after the last entry; a claimed one went on by itself from there to its
   * end. `playExpedition` refuses a record with a decision that its turn did not offer.
   */
  readonly decisions: readonly Decision[];
  /** When the outcome was handed over; `null` until then. Set once and never cleared. */
  readonly claimedAt: number | null;
};

export type Claim = {
  readonly journey: Journey;
  /** True only for the one call that resolved the journey; the outcome is due exactly then. */
  readonly resolved: boolean;
};

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function assertTime(time: unknown): asserts time is number {
  if (!Number.isSafeInteger(time) || (time as number) < 0) {
    throw new TypeError('Invalid time');
  }
}

const decisionKeys = {
  attack: ['actorId', 'action', 'targetId'],
  skill: ['actorId', 'action', 'skillId'],
} as const;

/** Well-formed with no field added. Whether its turn offered it is for `playExpedition` to tell. */
function isDecision(value: unknown): value is Decision {
  if (value === 'auto') {
    return true;
  }

  if (typeof value !== 'object' || value === null) {
    return false;
  }

  const fields = value as Record<string, unknown>;
  const { action } = fields;

  if (action !== 'attack' && action !== 'skill') {
    return false;
  }

  const keys: readonly string[] = decisionKeys[action];

  return Object.keys(fields).length === keys.length && keys.every((key) => isId(fields[key]));
}

function assertJourney(value: unknown): asserts value is Journey {
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('Invalid journey');
  }

  const { routeId, preparationId, loadout, seed, startedAt, decisions, claimedAt } = value as Record<string, unknown>;

  if (!isId(routeId)) {
    throw new TypeError('Invalid route');
  }

  if (preparationId !== null && !isId(preparationId)) {
    throw new TypeError('Invalid preparation');
  }

  if (!isPartyLoadout(loadout)) {
    throw new TypeError('Invalid loadout');
  }

  if (!Number.isInteger(seed) || (seed as number) < 0 || (seed as number) > 0xff_ff_ff_ff) {
    throw new RangeError('Invalid seed');
  }

  assertTime(startedAt);

  if (!Array.isArray(decisions) || !decisions.every(isDecision)) {
    throw new TypeError('Invalid decisions');
  }

  if (claimedAt === null) {
    return;
  }

  assertTime(claimedAt);

  if (claimedAt < startedAt) {
    throw new RangeError('Claimed before setting out');
  }
}

/**
 * Whether a value, such as one read back from storage, is a complete and consistent journey.
 * `claim` and `canStart` throw on anything this refuses.
 */
export function isJourney(value: unknown): value is Journey {
  try {
    assertJourney(value);

    return true;
  } catch {
    return false;
  }
}

/** Whether another journey may set out. One that is not claimed yet still holds its place. */
export function canStart(journeys: readonly Journey[], config: JourneyConfig = journeyConfig): boolean {
  if (!Number.isInteger(config.maxConcurrent) || config.maxConcurrent < 0) {
    throw new RangeError('Invalid limit');
  }

  // A malformed record must not be mistaken for a claimed one and free a place.
  for (const journey of journeys) {
    assertJourney(journey);
  }

  return journeys.filter(({ claimedAt }) => claimedAt === null).length < config.maxConcurrent;
}

/** A journey sets out with nothing decided yet: its battle waits on the first turn of the party. */
export function start(choice: JourneyChoice, seed: number, now: number): Journey {
  const journey = {
    routeId: choice.routeId,
    preparationId: choice.preparationId,
    loadout: choice.loadout,
    seed,
    startedAt: now,
    decisions: [],
    claimedAt: null,
  };

  assertJourney(journey);

  return journey;
}

/** The same journey with one more turn of the party decided. A claimed journey is closed. */
export function decide(journey: Journey, decision: Decision): Journey {
  assertJourney(journey);

  if (journey.claimedAt !== null) {
    throw new RangeError('Decided after the claim');
  }

  const decided = { ...journey, decisions: [...journey.decisions, decision] };

  assertJourney(decided);

  return decided;
}

/**
 * Resolves the journey if its record is not claimed yet. Otherwise the journey is returned as
 * it came, so claiming a claimed record changes nothing and yields nothing. Whether the battle
 * of the journey is over is for the caller to tell: it claims when it ends or is left to end
 * by itself.
 *
 * A device clock set back since the party left reads as the moment it left, so the record
 * never tells a claim before the departure.
 *
 * This is a pure function and remembers nothing, so "exactly once" is the caller's to keep:
 * - Pass the latest stored journey. The same unclaimed snapshot resolves on every call.
 * - Persist the returned record and use it from then on; only that record refuses to resolve.
 * - Commit the claimed record and the reward it pays in the same save, so neither can be
 *   stored without the other.
 */
export function claim(journey: Journey, now: number): Claim {
  assertJourney(journey);
  assertTime(now);

  if (journey.claimedAt !== null) {
    return { journey, resolved: false };
  }

  return { journey: { ...journey, claimedAt: Math.max(now, journey.startedAt) }, resolved: true };
}
