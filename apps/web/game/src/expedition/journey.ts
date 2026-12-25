// A timed expedition: it sets out at one moment, takes real time and is resolved exactly
// once. Pure: the caller passes the current time in, and nothing here reads a clock.
//
// A journey stores what decides its outcome (the choices, the loadout and the seed), not the outcome:
// `simulateExpedition` computes it again from the record plus the same simulation inputs
// (content, party and catalogs), however long the game was closed.
//
// Clock rules. The time comes from the device and is used as supplied; nothing here detects
// a clock that was changed:
// - Before `startedAt` the progress is clamped to zero, so a journey is never done before
//   it set out.
// - A clock moved forward completes it early. This is accepted while the save lives only on
//   the device; an authoritative time needs a server and is a later step.
//
// Range. Times are non-negative safe integers and a duration is a positive safe integer whose
// end (`startedAt + durationMs`) is also a safe integer, so every subtraction and comparison
// here is exact. Anything outside is rejected instead of being rounded into an early return.

import { isPartyLoadout } from './party-loadout';
import type { PartyLoadout } from './party-loadout';

export type JourneyConfig = {
  readonly durationMs: number;
  readonly maxConcurrent: number;
};

/** PROVISIONAL values, placeholders until the author decides them. Change them here only. */
export const journeyConfig: JourneyConfig = {
  /** How long every journey takes, whichever route it follows. */
  durationMs: 30 * 60 * 1000,
  /** Journeys that may be under way, or back and not yet claimed, at the same time. */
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
  readonly startedAt: number;
  readonly durationMs: number;
  /** When the outcome was handed over; `null` until then. Set once and never cleared. */
  readonly claimedAt: number | null;
};

export type JourneyProgress = {
  /** From `durationMs` down to 0. */
  readonly remainingMs: number;
  /** From 0 to 1. */
  readonly fraction: number;
  readonly done: boolean;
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

/** A journey that sets out at `startedAt` must also end within the safe range. */
function assertDuration(durationMs: unknown, startedAt: number): asserts durationMs is number {
  if (
    !Number.isSafeInteger(durationMs) ||
    (durationMs as number) <= 0 ||
    !Number.isSafeInteger(startedAt + (durationMs as number))
  ) {
    throw new RangeError('Invalid duration');
  }
}

function assertJourney(value: unknown): asserts value is Journey {
  if (typeof value !== 'object' || value === null) {
    throw new TypeError('Invalid journey');
  }

  const { routeId, preparationId, loadout, seed, startedAt, durationMs, claimedAt } = value as Record<string, unknown>;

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
  assertDuration(durationMs, startedAt);

  if (claimedAt === null) {
    return;
  }

  assertTime(claimedAt);

  if (claimedAt < startedAt + durationMs) {
    throw new RangeError('Claimed before the return');
  }
}

/**
 * Whether a value, such as one read back from storage, is a complete and consistent journey.
 * `progress`, `claim` and `canStart` throw on anything this refuses.
 */
export function isJourney(value: unknown): value is Journey {
  try {
    assertJourney(value);

    return true;
  } catch {
    return false;
  }
}

/** Whether another journey may set out. One that is back but not claimed still holds its place. */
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

export function start(
  choice: JourneyChoice,
  seed: number,
  now: number,
  config: JourneyConfig = journeyConfig,
): Journey {
  const journey = {
    routeId: choice.routeId,
    preparationId: choice.preparationId,
    loadout: choice.loadout,
    seed,
    startedAt: now,
    durationMs: config.durationMs,
    claimedAt: null,
  };

  assertJourney(journey);

  return journey;
}

export function progress(journey: Journey, now: number): JourneyProgress {
  assertJourney(journey);
  assertTime(now);

  const elapsedMs = Math.min(journey.durationMs, Math.max(0, now - journey.startedAt));

  return {
    remainingMs: journey.durationMs - elapsedMs,
    fraction: elapsedMs / journey.durationMs,
    done: elapsedMs === journey.durationMs,
  };
}

/**
 * Resolves the journey if it is back and its record is not claimed yet. Otherwise the journey
 * is returned as it came, so claiming early, or claiming a claimed record, changes nothing and
 * yields nothing.
 *
 * This is a pure function and remembers nothing, so "exactly once" is the caller's to keep:
 * - Pass the latest stored journey. The same unclaimed snapshot resolves on every call.
 * - Persist the returned record and use it from then on; only that record refuses to resolve.
 * - Commit the claimed record and the reward it pays in the same save, so neither can be
 *   stored without the other.
 */
export function claim(journey: Journey, now: number): Claim {
  const { done } = progress(journey, now);

  if (journey.claimedAt !== null || !done) {
    return { journey, resolved: false };
  }

  return { journey: { ...journey, claimedAt: now }, resolved: true };
}
