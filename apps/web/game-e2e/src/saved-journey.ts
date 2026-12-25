import type { Page } from '@playwright/test';

// The seed fixes every expedition, so the safe route is won with the first preparation.
export const sceneUrl = '/play/?seed=2';
export const saveKey = 'void-layer:save';
export const journeyMs = 30 * 60_000;

/**
 * Brings the party back without a page clock: the saved journey is moved into the past and
 * the page reopened on it, as after half an hour away.
 *
 * A combat that plays itself is drawn frame by frame. On a page clock those frames come from
 * timers the browser does not pace, and leaving the page afterwards takes several seconds
 * with the software renderer of the phone project: enough to run a test out of time. Tests
 * that play a combat after the wait therefore run on the real clock.
 */
export async function reopenAfterTheWait(page: Page) {
  await page.evaluate(
    ([key, elapsedMs]) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '') as { journey: { startedAt: number } };

      saved.journey.startedAt -= elapsedMs;
      localStorage.setItem(key, JSON.stringify(saved));
    },
    [saveKey, journeyMs] as const,
  );

  await page.reload();
}
