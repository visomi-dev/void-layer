import { expect, test } from '@playwright/test';
import type { Page } from '@playwright/test';

// The seed fixes every expedition, so both routes are won with the first preparation.
const sceneUrl = '/play/?seed=2';
// A journey takes this long (mm:ss); the tests move the page clock instead of waiting.
const journeyTime = '30:00';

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
      away: 'The party is away',
      backHeading: 'The party is back',
      timeLeft: 'Time left: 30:00',
      back: 'The expedition is back.',
      receive: 'See what happened',
      combat: 'The expedition',
      skip: 'Skip to the outcome',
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
      away: 'El grupo está fuera',
      backHeading: 'El grupo ha vuelto',
      timeLeft: 'Tiempo restante: 30:00',
      back: 'La expedición ha vuelto.',
      receive: 'Ver qué pasó',
      combat: 'La expedición',
      skip: 'Saltar al desenlace',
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
        const start = new Date('2026-01-01T00:00:00Z');

        // The page runs on a controlled clock, so the journeys can be waited out at once and
        // the second combat can be frozen below.
        await page.clock.install({ time: start });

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

        // The party is away for a while; nothing can be received before it is back.
        await expectStep(page, text.away);

        await expect(page.getByRole('button', { name: text.receive })).toBeHidden();

        await page.clock.fastForward(journeyTime);

        await expect(status).toHaveText(text.back);

        // The heading says so too, and keeps the focus it had.
        await expectStep(page, text.backHeading);

        await tabTo(page, 'button', text.receive, 'Enter');

        // The combat runs by itself and ends in a few seconds.
        await expectStep(page, text.combat);

        await expect(page.getByRole('button', { name: text.skip })).toBeVisible();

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

        // With time stopped the combat cannot play itself out, so only Skip reaches the outcome.
        await page.clock.pauseAt(new Date(start.getTime() + 3_600_000));

        await tabTo(page, 'button', text.depart, 'Enter');

        await expectStep(page, text.away);

        // The stopped clock shows the whole wait, and moves only when the test moves it.
        await expect(page.getByText(text.timeLeft)).toBeVisible();

        await page.clock.fastForward(journeyTime);

        await tabTo(page, 'button', text.receive, 'Enter');

        await expectStep(page, text.combat);

        await tabTo(page, 'button', text.skip, 'Enter');

        await expectStep(page, text.result);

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
    });
  });
}

test.describe('without a renderer', () => {
  test.use({ locale: 'en-US', reducedMotion: 'reduce', viewport: { width: 360, height: 640 } });

  test('stays playable as a document', { tag: ['@game', '@gateway'] }, async ({ page }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });

    // The page runs on a controlled clock, so the journey can be waited out at once.
    await page.clock.install();

    await page.goto(sceneUrl);

    await expect(page.locator('#game')).toBeHidden();

    await expect(page.locator('main')).not.toHaveAttribute('data-rendered');

    await page.getByRole('button', { name: 'Go to the crossing' }).click();

    await page.getByRole('radio', { name: 'The Bell Gallery', exact: true }).check();

    await page.getByRole('button', { name: 'Take this path' }).click();

    await page.getByRole('radio', { name: 'Leave as you are', exact: true }).check();

    await page.getByRole('button', { name: 'Set out' }).click();

    await expect(page.getByRole('heading', { name: 'The party is away', level: 2 })).toBeFocused();

    await page.clock.fastForward(journeyTime);

    await page.getByRole('button', { name: 'See what happened' }).click();

    // Health is readable as text while the combat steps on its own.
    await expect(page.getByRole('list', { name: 'Your party' }).getByRole('listitem')).toHaveCount(2);

    await expect(page.getByRole('heading', { name: 'Aftermath', level: 2 })).toBeFocused({ timeout: 15_000 });

    await expect(page.getByRole('status')).toHaveText('The party is driven back down.');

    await expect(page.getByText('You left with nothing prepared, and it showed.')).toBeVisible();

    await expect(page.getByText('You carry nothing back but the way down.')).toBeVisible();

    await expect(page.getByRole('button', { name: 'Return to the crossing' })).toBeVisible();
  });
});
