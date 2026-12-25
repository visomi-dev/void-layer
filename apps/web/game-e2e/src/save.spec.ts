import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The seed fixes every expedition, so the safe route is won with the first preparation.
const sceneUrl = '/play/?seed=2';
const saveKey = 'void-layer:save';
// A journey takes this long; the tests move the page clock or the saved journey instead of waiting.
const journeyTime = '30:00';
const journeyMs = 30 * 60_000;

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
      away: 'The party is away',
      back: 'The party is back',
      receive: 'See what happened',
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
      away: 'El grupo está fuera',
      back: 'El grupo ha vuelto',
      receive: 'Ver qué pasó',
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

/** Takes the safe route with the preselected preparation and sets out; the party is then away. */
async function setOut(page: Page, text: Text) {
  await page.getByRole('button', { name: text.begin }).click();

  await page.getByRole('radio', { name: text.safeRoute, exact: true }).check();

  await page.getByRole('button', { name: text.chooseRoute }).click();

  await page.getByRole('button', { name: text.depart }).click();

  await expect(heading(page, text.away)).toBeFocused();
}

/**
 * Brings the party back without a page clock: the saved journey is moved into the past and
 * the page reopened on it, as after half an hour away. Then the party is received.
 *
 * A combat that plays itself is drawn frame by frame. On a page clock those frames come from
 * timers the browser does not pace, and leaving the page afterwards takes several seconds
 * with the software renderer of the phone project: enough to run a test out of time. Tests
 * that reload after a played combat therefore run on the real clock.
 */
async function receiveAfterTheWait(page: Page, text: Text) {
  await page.evaluate(
    ([key, elapsedMs]) => {
      const saved = JSON.parse(localStorage.getItem(key) ?? '') as { journey: { startedAt: number } };

      saved.journey.startedAt -= elapsedMs;
      localStorage.setItem(key, JSON.stringify(saved));
    },
    [saveKey, journeyMs] as const,
  );

  await page.reload();

  await expect(heading(page, text.back)).toBeVisible();

  await page.getByRole('button', { name: text.receive }).click();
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

test.use({ viewport: { width: 360, height: 640 } });

for (const { locale, text } of languages) {
  test.describe(locale, () => {
    test.use({ locale });

    test('keeps the result and the clue after a reload', { tag: ['@game', '@gateway'] }, async ({ page }) => {
      await page.goto(sceneUrl);

      await setOut(page, text);

      await receiveAfterTheWait(page, text);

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

      await receiveAfterTheWait(page, text);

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

  test('during the combat reopens on its outcome', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    const [{ text }] = languages;
    const start = new Date('2026-01-01T00:00:00Z');

    // The page runs on a controlled clock, so the combat can be held at its very start.
    await page.clock.install({ time: start });

    await page.goto(sceneUrl);

    await page.getByRole('button', { name: text.begin }).click();

    await page.getByRole('radio', { name: 'The Bell Gallery', exact: true }).check();

    await page.getByRole('button', { name: text.chooseRoute }).click();

    await page.clock.pauseAt(new Date(start.getTime() + 3_600_000));

    await page.getByRole('button', { name: text.depart }).click();

    await expect(heading(page, text.away)).toBeVisible();

    await page.clock.fastForward(journeyTime);

    await page.getByRole('button', { name: text.receive }).click();

    // With time stopped the combat cannot play itself out before the page is left.
    await expect(heading(page, 'The expedition')).toBeVisible();

    await expect(page.getByRole('button', { name: 'Skip to the outcome' })).toBeVisible();

    // Seed 2 wins this route and seed 3 loses it. The reopened page shows the saved
    // victory, so the outcome comes from the saved seed and not from the address.
    await page.goto('/play/?seed=3');

    await expect(heading(page, text.result)).toBeVisible();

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

    await expect(heading(page, text.away)).toBeFocused();

    // The journey records what was taken, so the page that reopens fights the same expedition.
    const away = await savedGame(page);

    expect(JSON.parse(away ?? '{}')).toMatchObject({ version: 3, step: 'away', journey: { loadout } });

    await receiveAfterTheWait(page, text);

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

  test('waits out a journey across reloads and resolves it once', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    const [{ text }] = languages;
    const start = new Date('2026-01-01T00:00:00Z');
    const receive = page.getByRole('button', { name: text.receive });

    // The stopped clock moves only when the test moves it, so the time left is exact.
    await page.clock.install({ time: start });

    await page.goto(sceneUrl);

    await page.getByRole('button', { name: text.begin }).click();

    await page.getByRole('radio', { name: text.safeRoute, exact: true }).check();

    await page.getByRole('button', { name: text.chooseRoute }).click();

    await page.clock.pauseAt(new Date(start.getTime() + 3_600_000));

    await page.getByRole('button', { name: text.depart }).click();

    await expect(heading(page, text.away)).toBeFocused();

    await expect(page.getByText('Time left: 30:00')).toBeVisible();

    await page.clock.fastForward('10:00');

    await expect(page.getByText('Time left: 20:00')).toBeVisible();

    // Closing the page does not stop the journey or bring it back early.
    await page.reload();

    await expect(heading(page, text.away)).toBeVisible();

    await expect(page.getByText('Time left: 20:00')).toBeVisible();

    await expect(receive).toBeHidden();

    await expect(page.getByRole('status')).toBeEmpty();

    await page.clock.fastForward('20:00');

    await expect(page.getByRole('status')).toHaveText('The expedition is back.');

    await expect(page.getByText('Time left', { exact: false })).toBeHidden();

    // The heading says so too, and the tick that changed it left the focus where it was.
    await expect(heading(page, 'The party is back')).toBeVisible();

    await expect(heading(page, text.away)).toBeHidden();

    // A page reopened after the return offers the same action.
    await page.reload();

    await expect(heading(page, 'The party is back')).toBeVisible();

    await expect(page.getByRole('status')).toHaveText('The expedition is back.');

    await receive.click();

    // With time stopped the combat does not play itself out; the claim is saved already.
    await expect(heading(page, 'The expedition')).toBeFocused();

    const claimed = await savedGame(page);

    expect(JSON.parse(claimed ?? '{}')).toMatchObject({
      step: 'result',
      journey: { claimedAt: start.getTime() + 3_600_000 + 1_800_000 },
      clueIds: ['rope-burns'],
    });

    await page.getByRole('button', { name: 'Skip to the outcome' }).click();

    await expect(heading(page, text.result)).toBeFocused();

    await expect(page.getByRole('status')).toHaveText(text.victory);

    await expect(page.getByText(text.safeClue)).toBeVisible();

    // Reopening after the claim shows the result again and resolves nothing more.
    await page.reload();

    await expect(heading(page, text.result)).toBeVisible();

    await expect(page.getByRole('status')).toHaveText(text.victory);

    await expect(receive).toBeHidden();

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

    // Nothing is saved here, so only a page clock can wait the journey out. Leaving the page
    // after a combat played on that clock is slow (see `receiveAfterTheWait`), hence the time.
    test.slow();

    await page.clock.install();

    await page.goto(sceneUrl);

    await setOut(page, text);

    await page.clock.fastForward(journeyTime);

    await page.getByRole('button', { name: text.receive }).click();

    await expect(heading(page, text.result)).toBeFocused({ timeout: 15_000 });

    await page.reload();

    await expect(heading(page, text.intro)).toBeVisible();

    expect(errors).toEqual([]);
  });
});
