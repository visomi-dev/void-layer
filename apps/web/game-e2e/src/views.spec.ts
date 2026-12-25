import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { reopenOnFirstTurn, sceneUrl } from './saved-journey';

const languages = [
  {
    locale: 'en-US',
    text: {
      views: 'Views',
      expeditions: 'Expeditions',
      party: 'Party',
      results: 'Results',
      story: 'Story',
      intro: 'Arrival',
      begin: 'Go to the crossing',
      objective: 'Climb to the bell, learn who rings it, and come back with what you find.',
      members: ['The Traveller', 'The Elf'],
      health: 'Health',
      nothing: 'Nothing earned yet.',
      safeRoute: 'The Ash Stair',
      chooseRoute: 'Take this path',
      depart: 'Set out',
      combat: 'The expedition',
      automatic: 'Automatic',
      result: 'Aftermath',
      victory: 'The party returns with what it found.',
      safeItem: 'Dull lantern',
      safeClue: 'Rope burns',
    },
  },
  {
    locale: 'es-MX',
    text: {
      views: 'Vistas',
      expeditions: 'Expediciones',
      party: 'Grupo',
      results: 'Resultados',
      story: 'Historia',
      intro: 'Llegada',
      begin: 'Ir al cruce',
      objective: 'Sube hasta la campana, averigua quién la tañe y vuelve con lo que encuentres.',
      members: ['El Viajero', 'El Elfo'],
      health: 'Salud',
      nothing: 'Todavía no has conseguido nada.',
      safeRoute: 'La Escalera de Ceniza',
      chooseRoute: 'Tomar este camino',
      depart: 'Partir',
      combat: 'La expedición',
      automatic: 'Automático',
      result: 'Lo que queda',
      victory: 'El grupo regresa con lo que encontró.',
      safeItem: 'Farol opaco',
      safeClue: 'Quemaduras de cuerda',
    },
  },
];

function heading(page: Page, name: string) {
  return page.getByRole('heading', { name, level: 2, exact: true });
}

function viewButton(page: Page, views: string, name: string) {
  return page.getByRole('navigation', { name: views }).getByRole('button', { name, exact: true });
}

/** Moves focus to the next control, checks that it is the expected view and optionally opens it. */
async function tabToView(page: Page, views: string, name: string, key?: 'Enter') {
  await page.keyboard.press('Tab');

  await expect(viewButton(page, views, name)).toBeFocused();

  if (key) {
    await page.keyboard.press(key);
  }
}

// These tests are about the views, not about the picture. Without the lunge of each attack a battle
// draws about one frame a tick instead of one a display frame (17 against 121 for the battle of
// the safe route, counted on the phone project), which is what the software renderer of that
// project has to get through before the page can be left.
test.use({ reducedMotion: 'reduce', viewport: { width: 360, height: 640 } });

for (const { locale, text } of languages) {
  test.describe(locale, () => {
    test.use({ locale });

    test('opens the four views with the keyboard', { tag: ['@game', '@gateway'] }, async ({ page }) => {
      const panel = page.locator('#panel');
      const step = page.locator('#step');

      await page.goto('/play/');

      await expect(viewButton(page, text.views, text.expeditions)).toHaveAttribute('aria-current', 'page');

      await expect(page.getByRole('navigation', { name: text.views }).getByRole('button')).toHaveCount(4);

      // The scene comes first in the page, so its own control is still the first stop.
      await page.keyboard.press('Tab');

      await expect(page.getByRole('button', { name: text.begin })).toBeFocused();

      await tabToView(page, text.views, text.expeditions);

      await tabToView(page, text.views, text.party, 'Enter');

      // Opening a view moves focus to its heading and takes the place of the scene.
      await expect(heading(page, text.party)).toBeFocused();

      await expect(viewButton(page, text.views, text.party)).toHaveAttribute('aria-current', 'page');

      await expect(viewButton(page, text.views, text.expeditions)).not.toHaveAttribute('aria-current');

      await expect(step).toBeHidden();

      await expect(panel.getByRole('heading', { level: 3 })).toHaveText(text.members);

      await expect(panel.getByRole('term').first()).toHaveText(text.health);

      // From the heading, the navigation is the next stop again.
      await tabToView(page, text.views, text.expeditions);

      await tabToView(page, text.views, text.party);

      await tabToView(page, text.views, text.results, 'Enter');

      await expect(heading(page, text.results)).toBeFocused();

      await expect(panel.getByText(text.nothing)).toBeVisible();

      await tabToView(page, text.views, text.expeditions);

      await tabToView(page, text.views, text.party);

      await tabToView(page, text.views, text.results);

      await tabToView(page, text.views, text.story, 'Enter');

      await expect(heading(page, text.story)).toBeFocused();

      await expect(panel.getByRole('heading', { name: text.intro, level: 3 })).toBeVisible();

      await expect(panel.getByText(text.objective)).toBeVisible();

      // Back on the expeditions the scene is where it was, and its heading takes the focus.
      await tabToView(page, text.views, text.expeditions, 'Enter');

      await expect(heading(page, text.intro)).toBeFocused();

      await expect(panel).toBeHidden();

      await expect(viewButton(page, text.views, text.expeditions)).toHaveAttribute('aria-current', 'page');

      // From the heading of the scene its own control comes first, and the navigation after it.
      await page.keyboard.press('Tab');

      await expect(page.getByRole('button', { name: text.begin })).toBeFocused();

      await tabToView(page, text.views, text.expeditions);
    });

    test('keeps the expedition reachable from the other views', { tag: ['@game', '@gateway'] }, async ({ page }) => {
      const panel = page.locator('#panel');
      const status = page.getByRole('status');

      await page.goto(sceneUrl);

      await page.getByRole('button', { name: text.begin }).click();

      await page.getByRole('radio', { name: text.safeRoute, exact: true }).check();

      await page.getByRole('button', { name: text.chooseRoute }).click();

      await page.getByRole('button', { name: text.depart }).click();

      // The battle plays by itself on a timer. Taken up from its first turn it waits instead,
      // so nothing below has to happen before it ends.
      await reopenOnFirstTurn(page);

      await expect(heading(page, text.combat)).toBeVisible();

      // The battle is under way under another view, and the expeditions still show it.
      await viewButton(page, text.views, text.party).click();

      await expect(heading(page, text.party)).toBeFocused();

      await expect(heading(page, text.combat)).toBeHidden();

      await viewButton(page, text.views, text.expeditions).click();

      await expect(heading(page, text.combat)).toBeFocused();

      await viewButton(page, text.views, text.party).click();

      await page.reload();

      // A reopened game starts on the expeditions, whatever view was open before, and its
      // battle waits there until it is handed back to the party.
      await expect(heading(page, text.combat)).toBeVisible();

      await expect(viewButton(page, text.views, text.expeditions)).toHaveAttribute('aria-current', 'page');

      await page.getByRole('button', { name: text.automatic, exact: true }).click();

      // The combat plays on under the results, and its outcome is announced there too.
      await viewButton(page, text.views, text.results).click();

      await expect(heading(page, text.results)).toBeFocused();

      await expect(status).toHaveText(text.victory, { timeout: 15_000 });

      await expect(heading(page, text.results)).toBeFocused();

      await expect(panel.getByRole('heading', { name: text.safeClue, level: 3 })).toBeVisible();

      await expect(panel.getByText(text.safeItem)).toBeVisible();

      await expect(panel.getByText(text.safeRoute)).toBeVisible();

      await viewButton(page, text.views, text.expeditions).click();

      await expect(heading(page, text.result)).toBeFocused();
    });
  });
}
