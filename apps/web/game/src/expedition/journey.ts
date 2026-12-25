// A timed expedition: it sets out at one moment, takes real time and is resolved exactly
// once. Pure: the caller passes the current time in, and nothing here reads a clock.
//
// A journey stores what decides its outcome (the choices and the seed), not the outcome:
// `simulateExpedition` computes it again from the record alone, however long the game was closed.
//
// Clock rules. The time comes from the device, so the device can lie:
// - A clock moved back, even before `startedAt`, never completes a journey; the progress is
//   clamped to zero and the wait gets longer.
// - A clock moved forward completes it early. This is accepted while the save lives only on
//   the device; an authoritative time needs a server and is a later step.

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

function assertTime(time: number): void {
  if (!Number.isFinite(time)) {
    throw new TypeError('Invalid time');
  }
}

function assertDuration(durationMs: number): void {
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    throw new RangeError('Invalid duration');
  }
}

function assertJourney({ startedAt, durationMs, claimedAt }: Journey): void {
  assertTime(startedAt);
  assertDuration(durationMs);

  if (claimedAt !== null) {
    assertTime(claimedAt);
  }
}

/** Whether another journey may set out. One that is back but not claimed still holds its place. */
export function canStart(journeys: readonly Journey[], config: JourneyConfig = journeyConfig): boolean {
  return journeys.filter(({ claimedAt }) => claimedAt === null).length < config.maxConcurrent;
}

export function start(
  choice: JourneyChoice,
  seed: number,
  now: number,
  config: JourneyConfig = journeyConfig,
): Journey {
  assertTime(now);
  assertDuration(config.durationMs);

  if (!Number.isInteger(seed) || seed < 0 || seed > 0xff_ff_ff_ff) {
    throw new RangeError('Invalid seed');
  }

  return {
    routeId: choice.routeId,
    preparationId: choice.preparationId,
    seed,
    startedAt: now,
    durationMs: config.durationMs,
    claimedAt: null,
  };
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
 * Resolves the journey if it is back and nobody claimed it before. Otherwise the journey is
 * returned as it came, so claiming early or twice changes nothing and yields nothing.
 */
export function claim(journey: Journey, now: number): Claim {
  const { done } = progress(journey, now);

  if (journey.claimedAt !== null || !done) {
    return { journey, resolved: false };
  }

  return { journey: { ...journey, claimedAt: now }, resolved: true };
}
