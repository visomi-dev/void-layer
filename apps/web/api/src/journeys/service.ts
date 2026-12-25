import { randomInt } from 'node:crypto';

import { gameJourneys, type Database } from '@visomi-stack/backend-db';
import { HttpError } from '@visomi-stack/web-backend-shared';
import { and, desc, eq, isNull, sql } from 'drizzle-orm';

import type { JourneyChoice, JourneyView } from './contract';

/**
 * PROVISIONAL, until the author decides it. Mirrors `journeyConfig.maxConcurrent` in
 * `apps/web/game/src/expedition/journey.ts`, the provisional source of the rules. The database
 * enforces it as the `game_journeys_unclaimed_key` unique index, which can only express a limit
 * of one: raising this value needs a different constraint, not just a new number.
 */
export const maxUnclaimedJourneys = 1;

const listLimit = 20;

const stored = {
  id: gameJourneys.id,
  routeId: gameJourneys.routeId,
  preparationId: gameJourneys.preparationId,
  seed: gameJourneys.seed,
  startedAt: gameJourneys.startedAt,
  claimedAt: gameJourneys.claimedAt,
  // Measured with the database clock, so API instances cannot disagree and the device clock is
  // never consulted. It stops growing once the journey is claimed, and a clock stepped back
  // cannot make it negative.
  awayMs:
    sql`greatest(0, floor(extract(epoch from (coalesce(${gameJourneys.claimedAt}, now()) - ${gameJourneys.startedAt})) * 1000))`.mapWith(
      Number,
    ),
};

type Stored = {
  id: string;
  routeId: string;
  preparationId: string | null;
  seed: number;
  startedAt: Date;
  claimedAt: Date | null;
  awayMs: number;
};

function view({ startedAt, claimedAt, ...journey }: Stored): JourneyView {
  return {
    ...journey,
    startedAt: startedAt.toISOString(),
    claimedAt: claimedAt ? claimedAt.toISOString() : null,
  };
}

/** Journeys of one account. Every query is keyed by the account, so another account's row reads as missing. */
export class Journeys {
  constructor(private readonly database: Database) {}

  async start(userId: string, choice: JourneyChoice): Promise<JourneyView> {
    // The partial unique index refuses a second unclaimed journey, also for simultaneous starts.
    const [created] = await this.database
      .insert(gameJourneys)
      .values({ userId, ...choice, seed: randomInt(2 ** 32) })
      .onConflictDoNothing({ target: gameJourneys.userId, where: isNull(gameJourneys.claimedAt) })
      .returning(stored);

    if (!created) {
      throw new HttpError(409, 'journey_limit_reached');
    }

    return view(created);
  }

  async list(userId: string): Promise<JourneyView[]> {
    const journeys = await this.database
      .select(stored)
      .from(gameJourneys)
      .where(eq(gameJourneys.userId, userId))
      .orderBy(desc(gameJourneys.startedAt))
      .limit(listLimit);

    return journeys.map(view);
  }

  async read(userId: string, id: string): Promise<JourneyView> {
    const [journey] = await this.database.select(stored).from(gameJourneys).where(owned(userId, id));

    if (!journey) {
      throw new HttpError(404, 'journey_not_found');
    }

    return view(journey);
  }

  /**
   * Claimed once: one conditional UPDATE both checks and records the claim. A simultaneous
   * claim waits on the row lock, then sees `claimed_at` set and matches nothing.
   *
   * `resolved` only marks the call that recorded the claim. The stored record is the hand-over:
   * a caller whose response was lost gets it again with `resolved: false` and must still apply
   * it. The outcome is deterministic from the returned route, preparation and seed and is not
   * computed here; once rewards exist they are written in the same transaction as this update.
   */
  async claim(userId: string, id: string): Promise<{ journey: JourneyView; resolved: boolean }> {
    const [claimed] = await this.database
      .update(gameJourneys)
      .set({ claimedAt: sql`now()` })
      .where(and(owned(userId, id), isNull(gameJourneys.claimedAt)))
      .returning(stored);

    if (claimed) {
      return { journey: view(claimed), resolved: true };
    }

    // Already claimed, or not this account's: report the stored record, or 404.
    const journey = await this.read(userId, id);

    return { journey, resolved: false };
  }
}

function owned(userId: string, id: string) {
  return and(eq(gameJourneys.id, id), eq(gameJourneys.userId, userId));
}
