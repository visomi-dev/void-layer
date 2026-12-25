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

/**
 * Reopens the game on the first turn of the battle under way, as if it had been closed right
 * after setting out: the turns decided so far are taken off the saved journey and the page
 * reopened on it. A reopened battle waits on its turn, so what follows starts from a known one,
 * however many turns the party had taken by itself before the test could act.
 */
export async function reopenOnFirstTurn(page: Page) {
  await page.evaluate((key) => {
    const saved = JSON.parse(localStorage.getItem(key) ?? '') as { journey: { decisions: unknown[] } };

    saved.journey.decisions = [];
    localStorage.setItem(key, JSON.stringify(saved));
  }, saveKey);

  await page.reload();
}
