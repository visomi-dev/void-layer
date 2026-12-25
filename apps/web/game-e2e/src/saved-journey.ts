import type { Page } from '@playwright/test';

// The seed fixes every expedition, so the safe route is won with the first preparation.
export const sceneUrl = '/play/?seed=2';
export const saveKey = 'void-layer:save';
/** Ten years: far longer than any wait the game ever had. */
export const longAwayMs = 10 * 365 * 24 * 60 * 60_000;

/**
 * Reopens the game as after a very long time away, without a page clock: the saved journey is
 * moved into the past and the page reopened on it. Returns when the journey now says it set out.
 *
 * A page clock is not used for this. A combat is drawn frame by frame; on a page clock those
 * frames come from timers the browser does not pace, and leaving the page afterwards takes
 * several seconds with the software renderer of the phone project.
 */
export async function reopenLongAfter(page: Page) {
  const startedAt = await page.evaluate(
    ([key, elapsedMs]) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '') as { journey: { startedAt: number } };

      saved.journey.startedAt -= elapsedMs;
      localStorage.setItem(key, JSON.stringify(saved));

      return saved.journey.startedAt;
    },
    [saveKey, longAwayMs] as const,
  );

  await page.reload();

  return startedAt;
}

type SavedBattle = {
  step: string;
  seed: number | null;
  journey: { decisions: unknown[]; claimedAt: number | null };
  clueIds: string[];
};

/**
 * Reopens the game on the first turn of the expedition that just set out, as if it had been
 * closed at that moment: the saved game is put back to the battle nobody has fought yet, with
 * the clues held before setting out, and the page reopened on it.
 *
 * A battle starts by itself and plays on a timer, so a test cannot count on acting before any
 * given turn, or before the end. This does not depend on how far the battle went meanwhile, not
 * even on whether it is over; and a reopened battle waits on its turn for as long as it takes,
 * so everything after this call starts from a known turn and is not timed.
 */
export async function reopenOnFirstTurn(page: Page, clueIds: readonly string[] = []) {
  await page.evaluate(
    ([key, held]) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '') as SavedBattle;

      saved.step = 'combat';
      saved.seed = null;
      saved.journey.decisions = [];
      saved.journey.claimedAt = null;
      saved.clueIds = [...held];
      localStorage.setItem(key, JSON.stringify(saved));
    },
    [saveKey, clueIds] as const,
  );

  await page.reload();
}
