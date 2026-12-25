import type { Chapter } from './model';

/**
 * Whether the final encounter of the chapter has been won. A clue is earned only by winning
 * its route, and the final encounter is the last one of its routes, so the clue of any of
 * them tells it. A chapter without a final encounter is never complete.
 */
export function isChapterComplete(chapter: Chapter, clueIds: readonly string[]): boolean {
  const { finalEncounterId } = chapter;

  return (
    finalEncounterId !== undefined &&
    chapter.routes.some(
      ({ encounterIds, reward }) => encounterIds.includes(finalEncounterId) && clueIds.includes(reward.clueId),
    )
  );
}
