import { describe, expect, it } from 'vitest';

import { firstScene } from '../content/first-scene';

import { earnedRewards, viewIds } from './views';

describe('views', () => {
  it('opens on the expeditions, the first of the four', () => {
    expect(viewIds).toEqual(['expeditions', 'party', 'results', 'story']);
  });

  it('has earned nothing without clues', () => {
    expect(earnedRewards(firstScene, [])).toEqual([]);
  });

  it('tells the route and the item of each clue, in the order found', () => {
    expect(earnedRewards(firstScene, ['first-toll', 'rope-burns'])).toEqual([
      { routeId: 'bell-gallery', itemId: 'cracked-clapper', clueId: 'first-toll' },
      { routeId: 'ash-stair', itemId: 'dull-lantern', clueId: 'rope-burns' },
    ]);
  });

  it('leaves out a clue no route gives', () => {
    expect(earnedRewards(firstScene, ['gone'])).toEqual([]);
  });
});
