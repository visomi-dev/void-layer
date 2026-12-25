import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

import { reopenOnFirstTurn, saveKey } from './saved-journey';

// The seed fixes every expedition, so both routes are won with the first preparation.
const sceneUrl = '/play/?seed=2';

const languages = [
  {
    locale: 'en-US',
    lang: 'en',
    text: {
      intro: 'Arrival',
      begin: 'Go to the crossing',
      routes: 'Choose a path',
      safeRoute: 'The Ash Stair',
      riskyRoute: 'The Bell Gallery',
      chooseRoute: 'Take this path',
      preparation: 'Prepare',
      firstPreparation: 'Bind what is left of you',
      depart: 'Set out',
      combat: 'The expedition',
      takeControl: 'Take control',
      automatic: 'Automatic',
      anyTurn: 'choose an action',
      elfTurn: 'The Elf: choose an action',
      travellerTurn: 'The Traveller: choose an action',
      attackSoul: 'Attack Stray soul',
      attackGoblin: 'Attack Stair goblin',
      heavyStrike: 'Heavy strike',
      traveller: 'The Traveller',
      fallen: 'fallen',
      strikeEffect: 'Heavy strike: The Traveller used it 1× and dealt 14 damage in total.',
      spared: 'Without any of this',
      result: 'Aftermath',
      victory: 'The party returns with what it found.',
      reason: 'What you prepared before leaving held when it mattered.',
      safeItem: 'Dull lantern',
      safeClue: 'Rope burns',
      safeFragment: 'Each of them has rung the bell.',
      riskyItem: 'Cracked clapper',
      riskyClue: 'The first toll',
      riskyFragment: 'He was guarding the stair behind it.',
      takeOther: 'Take the other path: The Bell Gallery',
      // In the order of the page: the items and then the skills, each one given to nobody at first.
      loadout: ['Shield', 'Charm', 'Steady guard', 'Mend', 'Heavy strike'],
      // Who gets each of them on the second expedition, in the same order.
      carriers: ['Nobody', 'The Elf', 'The Traveller', 'Nobody', 'Nobody'],
      enemies: 'Against you',
      loadoutHeading: 'What you took',
      guardEffect: 'Steady guard: The Traveller used it 3×. Guarded hits taken: 2, for 2 damage in total.',
      charmEffect: 'Charm: The Elf never needed it.',
      verdict: 'The party would have won this expedition without any of this as well.',
    },
  },
  {
    locale: 'es-MX',
    lang: 'es',
    text: {
      intro: 'Llegada',
      begin: 'Ir al cruce',
      routes: 'Elige un camino',
      safeRoute: 'La Escalera de Ceniza',
      riskyRoute: 'La Galería de la Campana',
      chooseRoute: 'Tomar este camino',
      preparation: 'Prepárate',
      firstPreparation: 'Venda lo que queda de ti',
      depart: 'Partir',
      combat: 'La expedición',
      takeControl: 'Tomar el control',
      automatic: 'Automático',
      anyTurn: 'elige una acción',
      elfTurn: 'El Elfo: elige una acción',
      travellerTurn: 'El Viajero: elige una acción',
      attackSoul: 'Atacar: Alma extraviada',
      attackGoblin: 'Atacar: Goblin de la escalera',
      heavyStrike: 'Golpe fuerte',
      traveller: 'El Viajero',
      fallen: 'caído',
      strikeEffect: 'Golpe fuerte: El Viajero usó esta habilidad 1× e hizo 14 de daño en total.',
      spared: 'Sin nada de esto',
      result: 'Lo que queda',
      victory: 'El grupo regresa con lo que encontró.',
      reason: 'Lo que preparaste antes de partir resistió cuando hizo falta.',
      safeItem: 'Farol opaco',
      safeClue: 'Quemaduras de cuerda',
      safeFragment: 'Todos han tañido la campana.',
      riskyItem: 'Badajo agrietado',
      riskyClue: 'El primer toque',
      riskyFragment: 'Custodiaba la escalera que hay detrás.',
      takeOther: 'Tomar el otro camino: La Galería de la Campana',
      loadout: ['Escudo', 'Amuleto', 'Guardia firme', 'Curar', 'Golpe fuerte'],
      carriers: ['Nadie', 'El Elfo', 'El Viajero', 'Nadie', 'Nadie'],
      enemies: 'Contra ti',
      loadoutHeading: 'Lo que llevaste',
      guardEffect:
        'Guardia firme: El Viajero usó esta habilidad 3×. Golpes recibidos con guardia: 2, con 2 de daño en total.',
      charmEffect: 'Amuleto: El Elfo no llegó a necesitar este objeto.',
      verdict: 'El grupo habría ganado esta expedición también sin nada de esto.',
    },
  },
];

function collectErrors(page: Page) {
  const errors: string[] = [];

  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (entry) => {
    if (entry.type() === 'error') {
      errors.push(entry.text());
    }
  });

  return errors;
}

/** The illustrated figures of the stage, as Vite fingerprints them: one file per character of the first scene. */
const figureArtPath = /^\/play\/assets\/(?:left|right)-[\w-]{8}\.svg$/;
/** The stage fetches the art of a figure when it first stands on it: the party of two, then each enemy met. */
const partyArtFiles = 2;
const sceneArtFiles = 5;

/**
 * Records where the page sends requests and how its figure art is answered. Only requests that
 * reach the network are seen here, each under the origin of its URL; a `blob:` or `data:` URL is
 * not one of them, and keeping the page from using those is left to its content security policy.
 */
function collectRequests(page: Page) {
  const origins = new Set<string>();
  const art: { path: string; status: number; type: string | undefined }[] = [];

  page.on('request', (request) => origins.add(new URL(request.url()).origin));
  page.on('response', (response) => {
    const path = new URL(response.url()).pathname;

    if (figureArtPath.test(path)) {
      art.push({ path, status: response.status(), type: response.headers()['content-type'] });
    }
  });

  return { origins, art };
}

/** Every figure art file answered so far came as an SVG image, and each was fetched once. */
function expectArtServed(art: ReturnType<typeof collectRequests>['art'], files: number) {
  expect(art).toHaveLength(files);
  expect(new Set(art.map(({ path }) => path)).size).toBe(files);

  for (const file of art) {
    expect(file.status).toBe(200);
    expect(file.type).toMatch(/^image\/svg\+xml\b/);
  }
}

/** Moves focus to the next control, checks that it is the expected one and activates it. */
async function tabTo(page: Page, role: 'button' | 'combobox' | 'radio', name: string, key?: 'Enter') {
  const control = page.getByRole(role, { name, exact: true });

  await page.keyboard.press('Tab');

  await expect(control).toBeFocused();

  if (key) {
    await page.keyboard.press(key);
  }

  return control;
}

/** Each step moves focus to its heading, so the keyboard continues from the new content. */
async function expectStep(page: Page, heading: string, timeout?: number) {
  await expect(page.getByRole('heading', { name: heading, level: 2 })).toBeFocused({ timeout });
}

for (const { locale, lang, text } of languages) {
  test.describe(locale, () => {
    test.use({ locale });

    test('renders the first scene through the gateway', { tag: ['@game', '@gateway'] }, async ({ page }) => {
      const errors = collectErrors(page);
      const requests = collectRequests(page);
      const response = await page.goto('/play/');

      expect(response?.status()).toBe(200);

      await expect(page.locator('main')).toHaveAttribute('data-rendered', '');

      await expect(page.locator('canvas')).toBeVisible();

      await expect(page.locator('canvas')).toHaveAttribute('inert', '');

      // The stage draws its figures from art served by the game's own origin, under its policy.
      // Only the party stands on it before an expedition.
      await expect.poll(() => requests.art).toHaveLength(partyArtFiles);

      expectArtServed(requests.art, partyArtFiles);

      expect([...requests.origins]).toEqual([new URL(page.url()).origin]);

      await expect(page.locator('html')).toHaveAttribute('lang', lang);

      await expect(page.getByRole('heading', { name: 'Void Layer', level: 1 })).toBeVisible();

      await expect(page.getByRole('heading', { name: text.intro, level: 2 })).toBeVisible();

      await expect(page.getByRole('button', { name: text.begin })).toBeVisible();

      // Nothing the stage does not show was fetched meanwhile.
      expectArtServed(requests.art, partyArtFiles);

      expect(errors).toEqual([]);
    });

    test.describe('on a small portrait screen', () => {
      test.use({ viewport: { width: 360, height: 640 } });

      test('plays both routes with the keyboard', { tag: ['@game', '@gateway'] }, async ({ page }) => {
        const errors = collectErrors(page);
        const requests = collectRequests(page);
        const status = page.getByRole('status');

        await page.goto(sceneUrl);

        const iconLinks = page.locator('link[rel="icon"], link[rel="apple-touch-icon"]');

        await expect(iconLinks).toHaveCount(3);

        const icons = await iconLinks.all();

        for (const icon of icons) {
          const iconHref = await icon.getAttribute('href');
          const href = iconHref ?? '';

          expect(href).toMatch(/^\/play\/assets\/(?:favicon|apple-touch-icon-180)-[\w-]{8}\.(?:svg|ico|png)$/);
          const asset = await page.evaluate(async (path) => {
            const result = await fetch(path);

            return { status: result.status, type: result.headers.get('content-type') };
          }, href);

          expect(asset.status).toBe(200);
          expect(asset.type).toMatch(/^image\//);
        }

        await expect(page.locator('main')).toHaveAttribute('data-rendered', '');

        // Intro, then the two routes side by side with the safer one preselected.
        await tabTo(page, 'button', text.begin, 'Enter');

        await expectStep(page, text.routes);

        await expect(page.getByRole('radio', { name: text.riskyRoute, exact: true })).not.toBeChecked();

        const safeRoute = await tabTo(page, 'radio', text.safeRoute);

        await expect(safeRoute).toBeChecked();

        await tabTo(page, 'button', text.chooseRoute, 'Enter');

        await expectStep(page, text.preparation);

        const preparation = await tabTo(page, 'radio', text.firstPreparation);

        await expect(preparation).toBeChecked();

        // The loadout follows in the same form: one native select each, nothing taken by default.
        for (const name of text.loadout) {
          const select = await tabTo(page, 'combobox', name);

          await expect(select).toHaveValue('');
        }

        await tabTo(page, 'button', text.depart, 'Enter');

        // There is no wait: the party meets its first encounter at once. The battle starts in
        // automatic and runs by itself to its end, so nothing is expected of it on the way.
        await expectStep(page, text.result, 15_000);

        await expect(status).toHaveText(text.victory);

        await expect(page.getByText(text.reason)).toBeVisible();

        await expect(page.getByText(text.safeItem)).toBeVisible();

        await expect(page.getByText(text.safeClue)).toBeVisible();

        await expect(page.getByText(text.safeFragment)).toBeVisible();

        // Nothing was taken, so there is no loadout to explain.
        await expect(page.getByRole('heading', { name: text.loadoutHeading })).toBeHidden();

        // The clue opens a new decision: the other route, with a different consequence.
        await tabTo(page, 'button', text.takeOther, 'Enter');

        await expectStep(page, text.preparation);

        await expect(page.getByText(text.riskyRoute)).toBeVisible();

        await tabTo(page, 'radio', text.firstPreparation);

        // This time the Elf carries the charm and the Traveller takes the guard.
        for (const [index, name] of text.loadout.entries()) {
          const select = await tabTo(page, 'combobox', name);

          await select.selectOption({ label: text.carriers[index] });
        }

        await tabTo(page, 'button', text.depart, 'Enter');

        // This battle is not watched either: the party fights it by itself.
        await expectStep(page, text.result, 15_000);

        await expect(status).toHaveText(text.victory);

        await expect(page.getByText(text.riskyItem)).toBeVisible();

        await expect(page.getByText(text.riskyClue)).toBeVisible();

        await expect(page.getByText(text.riskyFragment)).toBeVisible();

        // The result tells what each thing taken did, and whether it changed the outcome.
        const effects = page.getByRole('list', { name: text.loadoutHeading }).getByRole('listitem');

        await expect(effects).toHaveText([text.guardEffect, text.charmEffect]);

        await expect(page.getByText(text.verdict)).toBeVisible();

        await expect(page.getByText(text.safeItem)).toBeHidden();

        await expect(page.getByText(text.safeFragment)).toBeHidden();

        // Both routes together brought every character of the scene onto the stage, and the
        // art of each was fetched once, from the game's own origin.
        await expect.poll(() => requests.art).toHaveLength(sceneArtFiles);

        expectArtServed(requests.art, sceneArtFiles);

        expect([...requests.origins]).toEqual([new URL(page.url()).origin]);

        expect(errors).toEqual([]);
      });

      test.describe('with a touch screen', () => {
        // The turns are the subject here, not the picture: without the lunge of each attack a
        // battle draws about one frame a tick (see the note in save.spec.ts).
        test.use({ hasTouch: true, reducedMotion: 'reduce' });

        test('chooses the turns of a battle and hands it back', { tag: ['@game', '@gateway'] }, async ({ page }) => {
          const errors = collectErrors(page);
          const status = page.getByRole('status');
          const turn = (name: string) => page.getByRole('heading', { name, level: 3 });
          const choice = (name: string) => page.getByRole('button', { name, exact: true });
          const enemies = page.getByRole('list', { name: text.enemies }).getByRole('listitem');
          const effects = page.getByRole('list', { name: text.loadoutHeading }).getByRole('listitem');
          const decisions = [
            { actorId: 'elf', action: 'attack', targetId: 'stair-goblin' },
            { actorId: 'traveller', action: 'skill', skillId: 'heavy-strike' },
          ];

          await page.goto(sceneUrl);

          await page.getByRole('button', { name: text.begin }).tap();

          await page.getByRole('radio', { name: text.safeRoute, exact: true }).check();

          await page.getByRole('button', { name: text.chooseRoute }).tap();

          await page
            .getByRole('combobox', { name: text.heavyStrike, exact: true })
            .selectOption({ label: text.traveller });

          await page.getByRole('button', { name: text.depart }).tap();

          // The battle starts by itself, on a timer that no step here may have to beat. It is
          // taken up from its first turn, as a game closed on setting out: in the hands of the
          // player, where it waits, and the page says which of the two ways to fight is in use.
          await reopenOnFirstTurn(page);

          await expect(page.getByRole('heading', { name: text.combat, level: 2 })).toBeVisible();

          await expect(turn(text.elfTurn)).toBeVisible();

          await expect(status).toContainText(text.elfTurn);

          await expect(choice(text.takeControl)).toHaveAttribute('aria-pressed', 'true');

          await expect(choice(text.automatic)).toHaveAttribute('aria-pressed', 'false');

          // Every choice is a native button, large enough for a finger.
          const box = await choice(text.attackGoblin).boundingBox();

          expect(box?.height).toBeGreaterThanOrEqual(44);

          // By touch: the Elf attacks the enemy that was picked, the enemies answer by themselves.
          await choice(text.attackGoblin).tap();

          await expect(turn(text.travellerTurn)).toBeFocused();

          await expect(status).toContainText(text.travellerTurn);

          // By keyboard, from the heading of the turn: the attacks first, then the skill that is ready.
          await tabTo(page, 'button', text.attackSoul);

          await tabTo(page, 'button', text.attackGoblin);

          await tabTo(page, 'button', text.heavyStrike, 'Enter');

          // The strike fells its target; the Elf is next, with one enemy left to attack.
          await expect(turn(text.elfTurn)).toBeFocused();

          await expect(enemies.nth(1)).toContainText(text.fallen);

          await expect(choice(text.attackGoblin)).toBeHidden();

          await expect(choice(text.attackSoul)).toBeVisible();

          // Each turn is saved as it is decided, with who decided it.
          const underWay = await page.evaluate((key) => localStorage.getItem(key), saveKey);

          expect(JSON.parse(underWay ?? '{}')).toMatchObject({
            step: 'combat',
            journey: { decisions, claimedAt: null },
          });

          // Back to automatic: the party finishes the battle by itself.
          await choice(text.automatic).tap();

          await expectStep(page, text.result, 15_000);

          await expect(status).toHaveText(text.victory);

          await expect(effects).toHaveText([text.strikeEffect]);

          await expect(page.getByText(text.reason)).toBeVisible();

          // The player chose turns, so nothing is said about the same expedition without the skill.
          await expect(page.getByText(text.spared)).toBeHidden();

          await expect(page.getByText(text.safeClue)).toBeVisible();

          const claimed = await page.evaluate((key) => localStorage.getItem(key), saveKey);

          expect(JSON.parse(claimed ?? '{}')).toMatchObject({ step: 'result', clueIds: ['rope-burns'] });

          // The reopened page fights the same battle again from the recorded decisions.
          await page.reload();

          await expect(page.getByRole('heading', { name: text.result, level: 2 })).toBeVisible();

          await expect(status).toHaveText(text.victory);

          await expect(effects).toHaveText([text.strikeEffect]);

          await expect(page.getByText(text.spared)).toBeHidden();

          await expect(page.getByText(text.safeClue)).toBeVisible();

          const reopened = await page.evaluate((key) => localStorage.getItem(key), saveKey);

          expect(reopened).toBe(claimed);

          expect(errors).toEqual([]);
        });

        test(
          'takes control of a battle that is playing by itself',
          { tag: ['@game', '@gateway'] },
          async ({ page }) => {
            const errors = collectErrors(page);
            const turn = page.getByRole('heading', { name: text.anyTurn, level: 3 });
            const choices = page.getByRole('group', { name: text.anyTurn }).getByRole('button');
            const takeControl = page.getByRole('button', { name: text.takeControl, exact: true });
            const automatic = page.getByRole('button', { name: text.automatic, exact: true });

            // With seed 12 and the preselected preparation, the battle of the Bell Gallery lasts
            // 26 ticks when nobody steers it: 7.8 s at 300 ms a tick, the longest of seeds 1 to 15.
            // The party has a turn from tick 1 and one in every round after it.
            await page.goto('/play/?seed=12');

            await page.getByRole('button', { name: text.begin }).tap();

            await page.getByRole('radio', { name: text.riskyRoute, exact: true }).check();

            await page.getByRole('button', { name: text.chooseRoute }).tap();

            await page.getByRole('button', { name: text.depart }).tap();

            // The one step that the battle does not wait for: it is the first thing done after
            // setting out, with those seconds to spare. Everything after it waits for the player.
            await takeControl.tap();

            // The battle stops on the next turn of the party, whichever that is by now.
            await expect(turn).toBeFocused();

            await expect(takeControl).toHaveAttribute('aria-pressed', 'true');

            await expect(automatic).toHaveAttribute('aria-pressed', 'false');

            // In the hands of the player nothing moves: three ticks later the health, the last
            // action and the turn are the same. The pause runs in the page and waits for nothing.
            const shown = () => page.evaluate(() => document.querySelector('#step')?.textContent);
            const waiting = await shown();

            await page.evaluate(() => new Promise((resolve) => setTimeout(resolve, 900)));

            const later = await shown();

            expect(later).toBe(waiting);

            await expect(turn).toBeVisible();

            // By touch: the first thing that the turn offers. It is recorded as chosen by the player.
            await choices.first().tap();

            const saved = await page.evaluate((key) => localStorage.getItem(key), saveKey);
            const { journey } = JSON.parse(saved ?? '{}') as { journey: { decisions: unknown[] } };

            expect(journey.decisions.filter((decision) => decision !== 'auto')).toHaveLength(1);

            // Handed back, the party fights on by itself to the end, whichever it is after that choice.
            await automatic.tap();

            await expectStep(page, text.result, 20_000);

            expect(errors).toEqual([]);
          },
        );
      });
    });
  });
}

test.describe('without a renderer', () => {
  test.use({ locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 360, height: 640 } });

  test('stays playable as a document', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });

    await page.goto(sceneUrl);

    await expect(page.locator('#game')).toBeHidden();

    await expect(page.locator('main')).not.toHaveAttribute('data-rendered');

    await page.getByRole('button', { name: 'Go to the crossing' }).click();

    await page.getByRole('radio', { name: 'The Bell Gallery', exact: true }).check();

    await page.getByRole('button', { name: 'Take this path' }).click();

    await page.getByRole('radio', { name: 'Leave as you are', exact: true }).check();

    await page.getByRole('button', { name: 'Set out' }).click();

    // Taken up from its first turn the battle waits, so reading it is not timed.
    await reopenOnFirstTurn(page);

    await expect(page.getByRole('heading', { name: 'The expedition', level: 2 })).toBeVisible();

    // Health is readable as text, and the battle then steps on its own to its end.
    await expect(page.getByRole('list', { name: 'Your party' }).getByRole('listitem')).toHaveCount(2);

    await page.getByRole('button', { name: 'Automatic', exact: true }).click();

    await expect(page.getByRole('heading', { name: 'Aftermath', level: 2 })).toBeFocused({ timeout: 15_000 });

    await expect(page.getByRole('status')).toHaveText('The party is driven back down.');

    await expect(page.getByText('You left with nothing prepared, and it showed.')).toBeVisible();

    await expect(page.getByText('You carry nothing back but the way down.')).toBeVisible();

    await expect(page.getByRole('button', { name: 'Return to the crossing' })).toBeVisible();
  });
});
