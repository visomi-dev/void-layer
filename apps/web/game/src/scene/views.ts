// The four views of the game and what the read-only ones show, as plain data. Pure: no DOM.
//
// The view on screen is not part of the saved game: a reopened game starts on the expeditions,
// which show whatever step the expedition is on.

import type { Chapter } from '../expedition';

export const viewIds = ['expeditions', 'party', 'results', 'story'] as const;
export type ViewId = (typeof viewIds)[number];

export type Earned = { readonly routeId: string; readonly itemId: string; readonly clueId: string };

/**
 * What the gathered clues say was brought back, in the order it was found. A reward is an
 * item and a clue together, so the clue alone tells the route and the item.
 */
export function earnedRewards(chapter: Chapter, clueIds: readonly string[]): Earned[] {
  return clueIds.flatMap((clueId) => {
    const route = chapter.routes.find(({ reward }) => reward.clueId === clueId);

    return route ? [{ routeId: route.id, itemId: route.reward.itemId, clueId }] : [];
  });
}
