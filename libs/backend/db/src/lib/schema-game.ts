import { sql } from 'drizzle-orm';
import { bigint, check, index, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core';

import { users } from './schema-auth';

// An expedition owned by one account, away for as long as the account takes to come back. The
// row stores what decides the outcome (the choices and the seed), and `claimed_at` records that
// the outcome was handed over, set once.
export const gameJourneys = pgTable(
  'game_journeys',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    userId: uuid('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    routeId: text('route_id').notNull(),
    preparationId: text('preparation_id'),
    // Unsigned 32-bit, which does not fit a signed `integer`.
    seed: bigint('seed', { mode: 'number' }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull().defaultNow(),
    claimedAt: timestamp('claimed_at', { withTimezone: true }),
  },
  (journey) => [
    // One journey under way, or back and not yet claimed, per account. Concurrent starts race on
    // this index, so the limit holds without application locks. It encodes a limit of exactly one.
    uniqueIndex('game_journeys_unclaimed_key')
      .on(journey.userId)
      .where(sql`${journey.claimedAt} IS NULL`),
    index('game_journeys_user_started_idx').on(journey.userId, journey.startedAt.desc()),
    check('game_journeys_route_id_check', sql`char_length(${journey.routeId}) BETWEEN 1 AND 64`),
    check(
      'game_journeys_preparation_id_check',
      sql`${journey.preparationId} IS NULL OR char_length(${journey.preparationId}) BETWEEN 1 AND 64`,
    ),
    check('game_journeys_seed_check', sql`${journey.seed} BETWEEN 0 AND 4294967295`),
    check(
      'game_journeys_claimed_at_check',
      sql`${journey.claimedAt} IS NULL OR ${journey.claimedAt} >= ${journey.startedAt}`,
    ),
  ],
);
