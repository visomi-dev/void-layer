import { describe, expect, it } from 'vitest';

import { isChapterComplete } from './chapter';
import type { Chapter, Combatant } from './model';

const enemy: Combatant = { id: 'enemy-1', figureId: 'enemy-1', maxHealth: 16, attack: 7, defense: 1, speed: 4 };
const chapter: Chapter = {
  id: 'chapter-a',
  routes: [
    { id: 'side', encounterIds: ['first'], danger: 1, ambushChance: 0, reward: { itemId: 'i-1', clueId: 'c-side' } },
    {
      id: 'short',
      encounterIds: ['last'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'i-2', clueId: 'c-short' },
    },
    {
      id: 'long',
      encounterIds: ['first', 'last'],
      danger: 1,
      ambushChance: 0,
      reward: { itemId: 'i-3', clueId: 'c-long' },
    },
  ],
  preparations: [],
  encounters: [
    { id: 'first', enemies: [enemy] },
    { id: 'last', enemies: [enemy] },
  ],
  finalEncounterId: 'last',
};

describe('chapter completion', () => {
  it('is not complete before any route is won', () => {
    expect(isChapterComplete(chapter, [])).toBe(false);
  });

  it('is not complete with the clue of a route that does not reach the final encounter', () => {
    expect(isChapterComplete(chapter, ['c-side'])).toBe(false);
  });

  it.each(['c-short', 'c-long'])('is complete with %s, the clue of a route that ends in it', (clueId) => {
    expect(isChapterComplete(chapter, ['c-side', clueId])).toBe(true);
  });

  it('is never complete in a chapter without a final encounter', () => {
    const { finalEncounterId: _removed, ...open } = chapter;

    expect(isChapterComplete(open, ['c-side', 'c-short', 'c-long'])).toBe(false);
  });

  it('ignores clues the chapter does not have', () => {
    expect(isChapterComplete(chapter, ['elsewhere'])).toBe(false);
  });
});
