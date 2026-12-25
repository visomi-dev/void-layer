import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { longAwayMs, reopenLongAfter, reopenOnFirstTurn, saveKey, sceneUrl } from './saved-journey';

const languages = [
  {
    locale: 'en-US',
    text: {
      intro: 'Arrival',
      begin: 'Go to the crossing',
      routes: 'Choose a path',
      safeRoute: 'The Ash Stair',
      chooseRoute: 'Take this path',
      depart: 'Set out',
      combat: 'The expedition',
      result: 'Aftermath',
      victory: 'The party returns with what it found.',
      safeClue: 'Rope burns',
      safeFragment: 'Each of them has rung the bell.',
      returnToCrossing: 'Return to the crossing',
      clues: 'Clues so far: Rope burns',
      explored: 'Already walked',
      rejected: 'Your saved game could not be restored. A new game has started.',
      startOver: 'Start over',
      startOverHeading: 'Start over?',
      keepPlaying: 'Keep playing',
      confirm: 'Erase and start over',
    },
  },
  {
    locale: 'es-MX',
    text: {
      intro: 'Llegada',
      begin: 'Ir al cruce',
      routes: 'Elige un camino',
      safeRoute: 'La Escalera de Ceniza',
      chooseRoute: 'Tomar este camino',
      depart: 'Partir',
      combat: 'La expedición',
      result: 'Lo que queda',
      victory: 'El grupo regresa con lo que encontró.',
      safeClue: 'Quemaduras de cuerda',
      safeFragment: 'Todos han tañido la campana.',
      returnToCrossing: 'Volver al cruce',
      clues: 'Pistas hasta ahora: Quemaduras de cuerda',
      explored: 'Ya recorrido',
      rejected: 'No se pudo recuperar tu partida guardada. Empezó una partida nueva.',
      startOver: 'Empezar de nuevo',
      startOverHeading: '¿Empezar de nuevo?',
      keepPlaying: 'Seguir jugando',
      confirm: 'Borrar y empezar de nuevo',
    },
  },
];

type Text = (typeof languages)[number]['text'];

function heading(page: Page, name: string) {
  return page.getByRole('heading', { name, level: 2 });
}

function savedGame(page: Page) {
  return page.evaluate((key) => localStorage.getItem(key), saveKey);
}

/**
 * Takes the safe route with the preselected preparation and sets out; the battle then runs by
 * itself, on a timer, so nothing is expected of the combat here.
 */
async function setOut(page: Page, text: Text) {
  await page.getByRole('button', { name: text.begin }).click();

  await page.getByRole('radio', { name: text.safeRoute, exact: true }).check();

  await page.getByRole('button', { name: text.chooseRoute }).click();

  await page.getByRole('button', { name: text.depart }).click();
}

/** The result of the risky route won by the guard on the Traveller and the charm on the Elf. */
async function expectLoadoutVictory(page: Page, text: Text) {
  await expect(page.getByRole('status')).toHaveText(text.victory);

  await expect(page.getByRole('list', { name: 'What you took' }).getByRole('listitem')).toHaveText([
    'Steady guard: The Traveller used it 3×. Guarded hits taken: 2, for 2 damage in total.',
    'Charm: it left The Elf standing at 1 health after a hit that would have been the last.',
  ]);

  await expect(page.getByText('Without any of this, the same expedition would have been lost.')).toBeVisible();

  await expect(page.getByText('The first toll')).toBeVisible();
}

// These tests are about what is saved, not about the picture. Without the lunge of each attack a battle
// draws about one frame a tick instead of one a display frame (17 against 121 for the battle of
// the safe route, counted on the phone project), which is what the software renderer of that
// project has to get through before the page can be left.
test.use({ reducedMotion: 'reduce', viewport: { width: 360, height: 640 } });

for (const { locale, text } of languages) {
  test.describe(locale, () => {
    test.use({ locale });

    test('keeps the result and the clue after a reload', { tag: ['@game', '@gateway'] }, async ({ page }) => {
      await page.goto(sceneUrl);

      await setOut(page, text);

      await expect(heading(page, text.result)).toBeFocused({ timeout: 15_000 });

      await page.reload();

      // The page loads like any other document: the restored step does not take focus.
      await expect(heading(page, text.result)).toBeVisible();

      await expect(heading(page, text.result)).not.toBeFocused();

      await expect(page.getByRole('status')).toHaveText(text.victory);

      await expect(page.getByText(text.safeClue)).toBeVisible();

      await expect(page.getByText(text.safeFragment)).toBeVisible();

      await page.getByRole('button', { name: text.returnToCrossing }).click();

      await expect(page.getByText(text.clues)).toBeVisible();

      await page.reload();

      await expect(heading(page, text.routes)).toBeVisible();

      await expect(page.getByText(text.clues)).toBeVisible();

      await expect(page.getByText(text.explored)).toBeVisible();
    });

    test('replaces a saved game it cannot read with a new one', { tag: ['@game', '@gateway'] }, async ({ page }) => {
      await page.goto(sceneUrl);

      await page.evaluate((key) => localStorage.setItem(key, '{"version":1,"step":'), saveKey);

      await page.reload();

      await expect(page.getByRole('status')).toHaveText(text.rejected);

      await expect(heading(page, text.intro)).toBeVisible();

      const cleared = await savedGame(page);

      expect(cleared).toBeNull();

      // The message gives way to the game as soon as it goes on.
      await page.getByRole('button', { name: text.begin }).click();

      await expect(page.getByRole('status')).toBeEmpty();

      await expect(heading(page, text.routes)).toBeFocused();
    });

    test('starts over after asking, with the keyboard', { tag: ['@game', '@gateway'] }, async ({ page }) => {
      const startOver = page.getByRole('button', { name: text.startOver, exact: true });
      const dialog = page.getByRole('dialog', { name: text.startOverHeading });

      await page.goto(sceneUrl);

      await expect(startOver).toBeHidden();

      await setOut(page, text);

      await expect(heading(page, text.result)).toBeFocused({ timeout: 15_000 });

      const box = await startOver.boundingBox();

      expect(box?.height).toBeGreaterThanOrEqual(44);

      // Escape and the first, focused answer both keep the game.
      await startOver.focus();

      await page.keyboard.press('Enter');

      await expect(dialog).toBeVisible();

      await expect(dialog.getByRole('button', { name: text.keepPlaying })).toBeFocused();

      await page.keyboard.press('Escape');

      await expect(dialog).toBeHidden();

      await expect(startOver).toBeFocused();

      await page.keyboard.press('Enter');

      await page.keyboard.press('Enter');

      await expect(dialog).toBeHidden();

      await expect(heading(page, text.result)).toBeVisible();

      const kept = await savedGame(page);

      expect(kept).not.toBeNull();

      await page.keyboard.press('Enter');

      await page.keyboard.press('Tab');

      await expect(dialog.getByRole('button', { name: text.confirm })).toBeFocused();

      await page.keyboard.press('Enter');

      await expect(heading(page, text.intro)).toBeFocused();

      await expect(startOver).toBeHidden();

      const erased = await savedGame(page);

      expect(erased).toBeNull();

      await page.reload();

      await expect(heading(page, text.intro)).toBeVisible();

      await page.getByRole('button', { name: text.begin }).click();

      await expect(heading(page, text.routes)).toBeFocused();

      await expect(page.getByText(text.explored)).toBeHidden();
    });
  });
}

test.describe('closing the page', () => {
  test.use({ locale: 'en-US' });

  test('during the battle reopens on the same turn', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    const [{ text }] = languages;
    const turn = (name: string) => page.getByRole('heading', { name, level: 3 });
    const standings = page.locator('.standings').getByRole('listitem');

    await page.goto(sceneUrl);

    await page.getByRole('button', { name: text.begin }).click();

    await page.getByRole('radio', { name: 'The Bell Gallery', exact: true }).check();

    await page.getByRole('button', { name: text.chooseRoute }).click();

    await page.getByRole('button', { name: text.depart }).click();

    // From the first turn on, whatever the party did by itself meanwhile. In the hands of the
    // player the battle waits on a turn for as long as it takes.
    await reopenOnFirstTurn(page);

    await expect(heading(page, text.combat)).toBeVisible();

    await expect(turn('The Elf: choose an action')).toBeVisible();

    await page.getByRole('button', { name: 'Attack Gallery sentry', exact: true }).click();

    await expect(turn('The Traveller: choose an action')).toBeFocused();

    const health = await standings.allTextContents();
    const left = await savedGame(page);

    expect(JSON.parse(left ?? '{}')).toMatchObject({
      version: 4,
      step: 'combat',
      journey: { decisions: [{ actorId: 'elf', action: 'attack', targetId: 'gallery-goblin' }], claimedAt: null },
    });

    // The reopened page stands on the turn that was left, with the same wounds, and waits on it:
    // the battle comes from the saved journey and not from the address.
    await page.goto('/play/?seed=3');

    await expect(heading(page, text.combat)).toBeVisible();

    await expect(turn('The Traveller: choose an action')).toBeVisible();

    await expect(page.getByRole('status')).toContainText('The Traveller: choose an action');

    await expect(standings).toHaveText(health);

    await expect(page.getByRole('button', { name: 'Attack Gallery sentry', exact: true })).toBeVisible();

    await expect(page.getByRole('button', { name: 'Automatic', exact: true })).toBeVisible();

    const reopened = await savedGame(page);

    expect(reopened).toBe(left);

    // Seed 2 wins this route and seed 3 loses it. Left to the party from here, the saved
    // battle is won, so the outcome comes from the saved seed too.
    // By keyboard, as every control of the battle can be used.
    await page.getByRole('button', { name: 'Skip to the outcome' }).press('Enter');

    await expect(heading(page, text.result)).toBeFocused();

    await expect(page.getByRole('status')).toHaveText(text.victory);

    await expect(page.getByText('The first toll')).toBeVisible();
  });

  test('keeps the outcome of the chosen loadout across reloads', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    const [{ text }] = languages;
    const loadout = [
      { memberId: 'traveller', skillIds: ['steady-guard'], equipmentIds: [] },
      { memberId: 'elf', skillIds: [], equipmentIds: ['charm'] },
    ];
    const give = (name: string, member: string) =>
      page.getByRole('combobox', { name, exact: true }).selectOption({ label: member });

    await page.goto(sceneUrl);

    await page.getByRole('button', { name: text.begin }).click();

    await page.getByRole('radio', { name: 'The Bell Gallery', exact: true }).check();

    await page.getByRole('button', { name: text.chooseRoute }).click();

    // Seed 2 loses this route unprepared with nothing taken, so a victory here is the loadout's.
    await page.getByRole('radio', { name: 'Leave as you are', exact: true }).check();

    // A member takes two skills at most: with a third, the form names the problem and stays.
    await give('Steady guard', 'The Traveller');

    await give('Mend', 'The Traveller');

    await give('Heavy strike', 'The Traveller');

    await page.getByRole('button', { name: text.depart }).click();

    await expect(heading(page, 'Prepare')).toBeVisible();

    const refused = await page
      .getByRole('combobox', { name: 'Mend', exact: true })
      .evaluate((select: HTMLSelectElement) => select.validationMessage);

    expect(refused).toBe('The Traveller can take at most 2 skills.');

    await give('Mend', 'Nobody');

    await give('Heavy strike', 'Nobody');

    await give('Charm', 'The Elf');

    await page.getByRole('button', { name: text.depart }).click();

    // The journey records what was taken, so the page that reopens fights the same expedition.
    // The battle plays by itself meanwhile, so the step it is saved on is not looked at here.
    const underWay = await savedGame(page);

    expect(JSON.parse(underWay ?? '{}')).toMatchObject({ version: 4, journey: { loadout } });

    await expect(heading(page, text.result)).toBeFocused({ timeout: 15_000 });

    await expectLoadoutVictory(page, text);

    // The reopened page computes the same outcome from the saved journey and its loadout.
    await page.reload();

    await expect(heading(page, text.result)).toBeVisible();

    await expectLoadoutVictory(page, text);

    const claimed = await savedGame(page);

    expect(JSON.parse(claimed ?? '{}')).toMatchObject({
      step: 'result',
      journey: { loadout },
      clueIds: ['first-toll'],
    });
  });

  test('leaves a battle for years and resolves it once', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    const [{ text }] = languages;
    const turn = page.getByRole('heading', { name: 'choose an action', level: 3 });
    const skip = page.getByRole('button', { name: 'Skip to the outcome' });

    await page.goto(sceneUrl);

    await setOut(page, text);

    // Left on its first turn: the battle waits there, however long the test takes to get here.
    await reopenOnFirstTurn(page);

    await expect(turn).toBeVisible();

    const left = await savedGame(page);
    const { journey } = JSON.parse(left ?? '{}') as { journey: { startedAt: number } };

    // Closed for ten years, the game reopens on the battle it left: nothing expired, nothing
    // is waited for, and the battle goes on only when the player acts.
    const startedAt = await reopenLongAfter(page);

    expect(startedAt).toBe(journey.startedAt - longAwayMs);

    await expect(heading(page, text.combat)).toBeVisible();

    await expect(turn).toBeVisible();

    await expect(page.getByRole('status')).toContainText('choose an action');

    await expect(page.getByRole('button', { name: 'Automatic', exact: true })).toBeVisible();

    const waiting = await savedGame(page);

    expect(JSON.parse(waiting ?? '{}')).toMatchObject({
      version: 4,
      step: 'combat',
      journey: { startedAt, claimedAt: null },
      clueIds: [],
    });

    await skip.click();

    await expect(heading(page, text.result)).toBeFocused();

    await expect(page.getByRole('status')).toHaveText(text.victory);

    await expect(page.getByText(text.safeClue)).toBeVisible();

    // The record keeps when the party set out and when its outcome was claimed.
    const claimed = await savedGame(page);

    expect(JSON.parse(claimed ?? '{}')).toMatchObject({
      step: 'result',
      journey: { startedAt, claimedAt: expect.any(Number) },
      clueIds: ['rope-burns'],
    });

    // Reopening after the claim shows the result again and resolves nothing more.
    await page.reload();

    await expect(heading(page, text.result)).toBeVisible();

    await expect(page.getByRole('status')).toHaveText(text.victory);

    await expect(skip).toBeHidden();

    const reopened = await savedGame(page);

    expect(reopened).toBe(claimed);

    await page.getByRole('button', { name: text.returnToCrossing }).click();

    await expect(page.getByText(text.clues, { exact: true })).toBeVisible();
  });

  test('follows the game another tab saves and erases', { tag: ['@game', '@gateway'] }, async ({ context, page }) => {
    const [{ text }] = languages;
    const other = await context.newPage();

    await page.goto(sceneUrl);

    await other.goto(sceneUrl);

    await page.getByRole('button', { name: text.begin }).click();

    await expect(heading(other, text.routes)).toBeVisible();

    await other.getByRole('button', { name: text.startOver, exact: true }).click();

    await other.getByRole('button', { name: text.confirm }).click();

    await expect(heading(other, text.intro)).toBeVisible();

    // The first tab does not keep its old screen, from which it would save the erased game again.
    await expect(heading(page, text.intro)).toBeVisible();

    const erased = await savedGame(page);

    expect(erased).toBeNull();
  });

  test('plays without saving when the storage is blocked', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    const [{ text }] = languages;
    const errors: string[] = [];

    page.on('pageerror', (error) => errors.push(error.message));

    await page.addInitScript(() => {
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('blocked', 'SecurityError');
        },
      });
    });

    await page.goto(sceneUrl);

    await setOut(page, text);

    // Nothing is saved here, and the battle is played all the same.
    await expect(heading(page, text.result)).toBeFocused({ timeout: 15_000 });

    await page.reload();

    await expect(heading(page, text.intro)).toBeVisible();

    expect(errors).toEqual([]);
  });
});
