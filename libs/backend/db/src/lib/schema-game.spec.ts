import { getTableConfig } from 'drizzle-orm/pg-core';
import { expect, it } from 'vitest';

import { users } from './schema-auth';
import { gameJourneys } from './schema-game';

it('keeps one unclaimed journey per account and removes journeys with their account', () => {
  const table = getTableConfig(gameJourneys);
  const [unclaimed, listing] = table.indexes;
  const [owner] = table.foreignKeys;

  expect(table.indexes.map((index) => index.config.name)).toEqual([
    'game_journeys_unclaimed_key',
    'game_journeys_user_started_idx',
  ]);
  expect(unclaimed.config.unique).toBe(true);
  expect(unclaimed.config.where).toBeDefined();
  expect(listing.config.unique).toBe(false);
  expect(owner.reference().foreignTable).toBe(users);
  expect(owner.onDelete).toBe('cascade');
  expect(table.checks.map((constraint) => constraint.name)).toEqual([
    'game_journeys_route_id_check',
    'game_journeys_preparation_id_check',
    'game_journeys_seed_check',
    'game_journeys_claimed_at_check',
  ]);
});
