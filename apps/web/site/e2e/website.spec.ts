import { expect, test, type Response } from '@playwright/test';

import { initialScriptBudget } from './support/performance';
import { selectTheme } from './support/theme';

const area = { tag: ['@site-pages', '@i18n', '@gateway'] };

const templateRoutes = ['docs/', 'architecture/', 'blog/', 'blog/rss.xml', 'blog/page/2/'];
const templatePosts = ['/en/blog/introducing-visomi-stack/', '/es/blog/presentacion-de-visomi-stack/'];
const catalogRoutes = ['ui/', 'ui/shell/', 'foundations/', 'button/'];
const home = {
  en: {
    title: 'Void Layer: a story-driven RPG with turn-based combat',
    description:
      'A story-driven browser RPG. Choose the route, ready your party, and fight in turns or let them fight for you. Play the first scene with no download or sign-up.',
    headline: 'You are reborn before a hundred-floor tower',
    play: 'Play the first scene',
    language: 'Español',
  },
  es: {
    title: 'Void Layer: RPG narrativo de combate por turnos',
    description:
      'RPG narrativo para navegador. Elige la ruta, prepara a tu grupo y pelea por turnos o deja que pelee por ti. Juega la primera escena, sin descargas ni registro.',
    headline: 'Renaces frente a una torre de cien pisos',
    play: 'Jugar la primera escena',
    language: 'English',
  },
} as const;
const phones = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 430, height: 932 },
];

for (const locale of ['en', 'es'] as const) {
  test(`the ${locale} home presents Void Layer and links to the game on a phone`, area, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });

    await page.goto(`/${locale}/`);

    const heading = page.getByRole('heading', { level: 1 });
    const { headline } = home[locale];

    await expect(heading).toHaveCount(1);

    await expect(heading).toBeVisible();

    await expect(heading).toHaveAccessibleName(headline);

    await expect(page.getByRole('main').getByRole('img', { name: 'Void Layer', exact: true })).toBeVisible();

    await expect(page).toHaveTitle(home[locale].title);

    // The hero and the closing section both offer the game.
    const offers = page.getByRole('main').getByRole('link', { name: home[locale].play, exact: true });

    await expect(offers).toHaveCount(2);

    const play = offers.first();

    await expect(play).toBeVisible();

    await expect(play).toHaveAttribute('href', '/play/');

    const target = await play.boundingBox();

    expect(target?.height).toBeGreaterThanOrEqual(44);

    // One link in the progress section and one in the footer.
    await expect(page.getByRole('main').locator('a[href="https://github.com/visomi-dev/void-layer"]')).toHaveCount(1);

    await expect(page.locator('a[href="https://github.com/visomi-dev/void-layer"]')).toHaveCount(2);

    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

    expect(fits).toBe(true);

    const text = await page.locator('body').innerText();

    expect(text).not.toMatch(/visomi stack/i);
  });

  for (const width of [360, 1024, 1440]) {
    test(`the ${locale} header links to the game at ${width}px`, area, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });

      await page.goto(`/${locale}/`);

      const link = page
        .locator('[data-site-header]')
        .getByRole('link', { name: locale === 'en' ? 'Play' : 'Jugar', exact: true });

      await expect(link).toBeVisible();

      await expect(link).toHaveAttribute('href', '/play/');

      const target = await link.boundingBox();
      const headerBox = await page.locator('[data-site-header]').boundingBox();

      expect(target?.height).toBeGreaterThanOrEqual(44);
      expect(headerBox?.height).toBeLessThan(90);
    });
  }

  test(`the ${locale} home declares its canonical address, languages and social card`, area, async ({ request }) => {
    const response = await request.get(`/${locale}/`);
    const html = await response.text();
    const origin = 'https://void-layer.visomi.dev';

    expect(response.status()).toBe(200);
    expect(html).toContain(`<link rel="canonical" href="${origin}/${locale}/">`);
    expect(html).toContain(`<meta property="og:url" content="${origin}/${locale}/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="en" href="${origin}/en/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="es" href="${origin}/es/">`);
    expect(html).toContain(`<link rel="alternate" hreflang="x-default" href="${origin}/en/">`);
    expect(html).toContain('<meta property="og:site_name" content="Void Layer">');
    expect(html).toContain(`<title>${home[locale].title}</title>`);
    expect(html).toContain(`<meta property="og:title" content="${home[locale].title}">`);
    expect(html).toContain(`<meta name="description" content="${home[locale].description}">`);
    expect(html).toContain(`<meta property="og:description" content="${home[locale].description}">`);
    expect(html).toMatch(new RegExp(`<meta property="og:image" content="${origin}/[^"]+\\.png">`));
    expect(html).not.toContain('name="robots"');
    expect(html).not.toMatch(/visomi[- ]stack/i);
  });

  test(`the ${locale} template pages are not served`, area, async ({ request }) => {
    for (const route of templateRoutes) {
      const response = await request.get(`/${locale}/${route}`);

      expect(response.status(), route).toBe(404);
    }
  });

  test(`the ${locale} component catalog stays out of search results`, area, async ({ request }) => {
    for (const route of catalogRoutes) {
      const response = await request.get(`/${locale}/${route}`);
      const html = await response.text();

      expect(response.status(), route).toBe(200);
      expect(html, route).toContain('<meta name="robots" content="noindex">');
      expect(html, route).not.toMatch(/visomi stack/i);
    }
  });

  test(`public ${locale} pages render complete HTML through Express`, area, async ({ request }) => {
    for (const suffix of ['', 'privacy/', 'foundations/', 'ui/']) {
      const response = await request.get(`/${locale}/${suffix}`);
      const html = await response.text();

      expect(response.status()).toBe(200);
      expect(html).toContain(`<html lang="${locale}"`);
      expect(html.match(/<main /g)).toHaveLength(1);
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      expect(html).toContain('property="og:description"');
      expect(html).toContain('rel="icon"');
      expect(html).not.toContain('astro-island');
      expect(html).not.toContain('ng-version');
      expect(response.headers()['content-security-policy']).not.toContain('unsafe-inline');
    }
  });

  test(`the ${locale} homepage keeps its scripts small and the privacy page switches theme`, area, async ({ page }) => {
    const scripts: Promise<number>[] = [];
    const errors: string[] = [];

    const recordScriptSize = (resource: Response) => {
      if (resource.request().resourceType() === 'script') {
        scripts.push(resource.body().then((body) => body.length));
      }
    };

    page.on('pageerror', (error) => errors.push(error.message));
    page.on('response', recordScriptSize);

    await page.goto(`/${locale}/`);

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    page.off('response', recordScriptSize);

    const sizes = await Promise.all(scripts);

    expect(sizes).toHaveLength(2);
    expect(sizes.reduce((total, size) => total + size, 0)).toBeLessThan(initialScriptBudget);
    expect(errors).toEqual([]);

    // The home page has one approved palette; the theme control lives on the pages that keep the shared header.
    await expect(page.locator('[data-theme-switcher]')).toHaveCount(0);

    await page.goto(`/${locale}/privacy/`);

    const switcher = page.getByRole('button', { name: locale === 'en' ? 'Dark theme' : 'Tema oscuro', exact: true });

    await expect(switcher).toBeEnabled();

    await expect(switcher).toHaveAttribute('aria-pressed', 'false');

    await switcher.focus();

    await page.keyboard.press('Space');

    await expect(switcher).toHaveAttribute('aria-pressed', 'true');

    await expect(page.locator('html')).toHaveClass('dark');

    await page.reload();

    await expect(switcher).toHaveAttribute('aria-pressed', 'true');

    await switcher.focus();

    await page.keyboard.press('Enter');

    await expect(switcher).toHaveAttribute('aria-pressed', 'false');

    await expect(page.locator('html')).toHaveClass('');

    expect(errors).toEqual([]);
  });
}

test('the game link and locale changes work without JavaScript', area, async ({ browser }, info) => {
  const context = await browser.newContext({
    javaScriptEnabled: false,
    viewport: { width: 360, height: 800 },
    reducedMotion: 'reduce',
    baseURL: info.project.use.baseURL,
  });

  try {
    const page = await context.newPage();

    await page.goto('/es/');

    await page.keyboard.press('Tab');

    await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused();

    await page.keyboard.press('Enter');

    await expect(page.getByRole('main')).toBeFocused();

    const language = page.getByRole('navigation', { name: 'Idioma', exact: true });
    const english = language.getByRole('link', { name: 'English', exact: true });

    await expect(page.locator('html')).toHaveAttribute('lang', 'es');

    await expect(language.getByRole('link')).toHaveCount(1);

    await expect(english).toHaveAttribute('hreflang', 'en');

    await english.focus();

    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/en\/$/);

    await expect(page.locator('html')).toHaveAttribute('lang', 'en');

    await expect(
      page
        .getByRole('navigation', { name: 'Language', exact: true })
        .getByRole('link', { name: 'Español', exact: true }),
    ).toHaveAttribute('hreflang', 'es');

    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(home.en.headline);

    const play = page.getByRole('main').getByRole('link', { name: home.en.play, exact: true }).first();

    await play.focus();

    const game = page.waitForResponse((response) => new URL(response.url()).pathname === '/play/');

    await page.keyboard.press('Enter');

    const opened = await game;

    expect(opened.status()).toBe(200);

    await expect(page).toHaveURL(/\/play\/$/);

    // Scripts are off in this context, so only the game's static mount is present; web-game-e2e covers the canvas.
    await expect(page.locator('main #game')).toBeAttached();
  } finally {
    await context.close();
  }
});

test('public navigation points to real routes and leaves the template pages out', area, async ({ page, request }) => {
  const paths = new Set<string>();
  const offered = new Set<string>();

  for (const route of ['/es/', '/es/privacy/', '/en/', '/en/privacy/']) {
    await page.goto(route);

    const destinations = await page
      .locator('a[href]')
      .evaluateAll((links) => links.map((link) => link.getAttribute('href') ?? ''));

    for (const destination of destinations) {
      offered.add(destination);

      if (destination.startsWith('/es/') || destination.startsWith('/en/')) {
        paths.add(destination.split('#')[0]);
      }

      if (destination.startsWith('#')) {
        await expect(page.locator(`[id="${destination.slice(1)}"]`)).toHaveCount(1);
      }
    }
  }

  expect([...offered].filter((href) => /\/(docs|architecture|blog|ui|foundations|button)(\/|$)/.test(href))).toEqual(
    [],
  );
  expect([...offered].filter((href) => /visomi-stack/i.test(href))).toEqual([]);
  expect([...offered]).toContain('/play/');
  expect([...offered]).toContain('https://github.com/visomi-dev/void-layer');
  expect([...paths].sort()).toEqual(['/en/', '/en/privacy/', '/es/', '/es/privacy/']);

  for (const path of [...paths, '/play/']) {
    const response = await request.get(path);

    expect(response.status(), path).toBe(200);
  }
});

test('the sitemap and robots file list only the home and privacy pages', area, async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  const sitemap = await response.text();
  const origin = 'https://void-layer.visomi.dev';

  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toContain('application/xml');
  expect([...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]).sort()).toEqual([
    `${origin}/en/`,
    `${origin}/en/privacy/`,
    `${origin}/es/`,
    `${origin}/es/privacy/`,
  ]);

  const robots = await request.get('/robots.txt');
  const rules = await robots.text();

  expect(rules).toContain(`Sitemap: ${origin}/sitemap.xml`);

  for (const path of templatePosts) {
    const post = await request.get(path);

    expect(post.status(), path).toBe(404);
  }
});

for (const width of [320, 360, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`public website at ${width}px in ${theme}`, area, async ({ page }, info) => {
      await page.setViewportSize({ width, height: 900 });

      await page.emulateMedia({ reducedMotion: 'reduce' });

      for (const route of ['', 'privacy/']) {
        await page.goto(`/es/${route}`);

        // The home page has one approved palette and no theme control.
        if (route) {
          await selectTheme(page, theme);

          await expect(page.locator('html')).toHaveClass(theme === 'dark' ? 'dark' : '');
        } else {
          await expect(page.locator('[data-theme-switcher]')).toHaveCount(0);

          await expect(page.locator('html')).toHaveClass('');
        }

        await page.evaluate(() => document.fonts.ready);

        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

        expect(fits, route).toBe(true);

        await expect(page.getByRole('main')).toHaveCount(1);

        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

        const suffix = route.replaceAll('/', '') || 'home';

        await page.screenshot({ path: info.outputPath(`${suffix}-viewport.png`), animations: 'disabled' });

        await page.screenshot({ path: info.outputPath(`${suffix}-full.png`), fullPage: true, animations: 'disabled' });
      }
    });
  }
}

test('shared page text retains readable contrast in both themes', area, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  // The privacy page keeps the shared header and footer in both themes.
  await page.goto('/en/privacy/');

  for (const theme of ['light', 'dark']) {
    await selectTheme(page, theme);

    const ratios = await page.locator('[data-site-header], main, footer').evaluateAll((regions) => {
      const canvas = document.createElement('canvas');

      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });

      if (!context) {
        throw new Error('Canvas context unavailable');
      }

      // Painting each layer in order resolves translucent surfaces and text colors.
      const luminance = (layers: string[]) => {
        context.clearRect(0, 0, 1, 1);

        for (const layer of layers) {
          context.fillStyle = layer;
          context.fillRect(0, 0, 1, 1);
        }

        const rgb = [...context.getImageData(0, 0, 1, 1).data].slice(0, 3);

        return rgb
          .map((channel) => channel / 255)
          .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
          .reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);
      };

      return regions.flatMap((region) =>
        [...region.querySelectorAll('h1 span, h2, h3, p, a, li > span')]
          .filter((element) => element.getClientRects().length > 0 && element.textContent.trim() !== '')
          .map((element) => {
            const surfaces: string[] = [];

            for (let node: Element | null = element; node; node = node.parentElement) {
              surfaces.unshift(getComputedStyle(node).backgroundColor);
            }

            const background = luminance(surfaces);
            const foreground = luminance([...surfaces, getComputedStyle(element).color]);

            return (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
          }),
      );
    });

    expect(ratios.length).toBeGreaterThan(15);
    expect(Math.min(...ratios)).toBeGreaterThanOrEqual(4.5);
  }
});

test('home text on plain surfaces retains readable contrast', area, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto('/en/');

  // The hero, its header and the combat heading sit on painted artwork that computed colors cannot describe.
  const failures = await page
    .locator('main > section:not(:first-child), footer')
    .evaluateAll((regions) => {
      const canvas = document.createElement('canvas');

      canvas.width = 1;
      canvas.height = 1;
      const context = canvas.getContext('2d', { willReadFrequently: true });

      if (!context) {
        throw new Error('Canvas context unavailable');
      }

      const paint = (color: string) => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);

        return [...context.getImageData(0, 0, 1, 1).data];
      };
      const luminance = (color: string) =>
        paint(color)
          .slice(0, 3)
          .map((channel) => channel / 255)
          .map((channel) => (channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4))
          .reduce((total, channel, index) => total + channel * [0.2126, 0.7152, 0.0722][index], 0);

      // The nearest painted ancestor is a flat color or a gradient; a gradient counts as each of its opaque stops.
      const surfaces = (element: Element): string[] => {
        for (let node: Element | null = element; node; node = node.parentElement) {
          const style = getComputedStyle(node);
          const stops = style.backgroundImage.includes('gradient')
            ? (style.backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).filter((stop) => paint(stop)[3] === 255)
            : [];

          if (stops.length > 0) {
            return stops;
          }

          if (paint(style.backgroundColor)[3] === 255) {
            return [style.backgroundColor];
          }
        }

        return [];
      };

      return regions.flatMap((region) =>
        [...region.querySelectorAll('h2:not(.combat > h2), h3, p, a, li, dt, dd, summary, small')]
          .filter((element) => element.getClientRects().length > 0 && element.textContent.trim() !== '')
          .map((element) => {
            const style = getComputedStyle(element);
            const size = Number.parseFloat(style.fontSize);
            const large = size >= 24 || (size >= 18.66 && Number(style.fontWeight) >= 700);
            const foreground = luminance(style.color);
            const ratios = surfaces(element).map((surface) => {
              const background = luminance(surface);

              return (Math.max(background, foreground) + 0.05) / (Math.min(background, foreground) + 0.05);
            });

            return {
              text: element.textContent.trim().slice(0, 40),
              ratio: Math.min(...ratios),
              needed: large ? 3 : 4.5,
            };
          }),
      );
    })
    .then((samples) => {
      expect(samples.length).toBeGreaterThan(40);

      return samples.filter((sample) => sample.ratio < sample.needed);
    });

  expect(failures).toEqual([]);
});

for (const locale of ['en', 'es'] as const) {
  const other = locale === 'en' ? 'es' : 'en';

  for (const viewport of phones) {
    test(
      `the ${locale} hero offers the game clear of the privacy notice at ${viewport.width}x${viewport.height}`,
      area,
      async ({ page }) => {
        await page.setViewportSize(viewport);

        await page.emulateMedia({ reducedMotion: 'reduce' });

        await page.goto(`/${locale}/`);

        const hero = page.getByRole('main').locator('section').first();
        const play = hero.getByRole('link', { name: home[locale].play, exact: true });
        const notice = page.locator('[data-consent="notice"]');

        await expect(hero.getByRole('heading', { level: 1, name: home[locale].headline })).toBeVisible();

        await expect(notice).toBeVisible();

        await expect(play).toHaveAttribute('href', '/play/');

        await page.evaluate(() => document.fonts.ready);

        const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

        expect(fits).toBe(true);

        await play.scrollIntoViewIfNeeded();

        await expect(play).toBeInViewport({ ratio: 1 });

        const target = await play.boundingBox();
        const card = await notice.boundingBox();

        expect(target!.height).toBeGreaterThanOrEqual(44);
        expect(target!.x).toBeGreaterThanOrEqual(0);
        expect(target!.x + target!.width).toBeLessThanOrEqual(viewport.width);

        const apart =
          card!.x >= target!.x + target!.width ||
          card!.x + card!.width <= target!.x ||
          card!.y >= target!.y + target!.height ||
          card!.y + card!.height <= target!.y;

        expect(apart).toBe(true);

        // Nothing else is painted over the middle of the link.
        const reachable = await play.evaluate((link) => {
          const box = link.getBoundingClientRect();

          return link.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2));
        });

        expect(reachable).toBe(true);

        await play.click();

        await expect(page).toHaveURL(/\/play\/$/);
      },
    );
  }

  for (const viewport of [
    { width: 1366, height: 900 },
    { width: 1024, height: 768 },
  ]) {
    test(
      `the ${locale} hero stays clear of the floating privacy notice at ${viewport.width}x${viewport.height}`,
      area,
      async ({ page }) => {
        await page.setViewportSize(viewport);

        await page.goto(`/${locale}/`);

        const hero = page.getByRole('main').locator('section').first();
        const play = hero.getByRole('link', { name: home[locale].play, exact: true });
        const notice = page.locator('[data-consent="notice"]');

        await expect(notice).toBeVisible();

        await expect(notice).toHaveCSS('position', 'fixed');

        await expect(play).toBeInViewport({ ratio: 1 });

        await page.evaluate(() => document.fonts.ready);

        const target = await play.boundingBox();
        const card = await notice.boundingBox();
        const intro = await hero.locator('p').boundingBox();
        const text = await page.getByRole('heading', { level: 1 }).boundingBox();

        for (const box of [target!, intro!]) {
          const apart =
            card!.x >= box.x + box.width ||
            card!.x + card!.width <= box.x ||
            card!.y >= box.y + box.height ||
            card!.y + card!.height <= box.y;

          expect(apart).toBe(true);
        }

        expect(card!.x).toBeGreaterThanOrEqual(target!.x + target!.width);

        if (viewport.width === 1366) {
          expect(card!.x).toBeGreaterThanOrEqual(text!.x + text!.width);
        }
      },
    );
  }

  test(`the ${locale} language link opens the ${other} home`, area, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 740 });

    await page.goto(`/${locale}/`);

    const language = page
      .locator('[data-site-header]')
      .getByRole('navigation', { name: locale === 'en' ? 'Language' : 'Idioma', exact: true })
      .getByRole('link');

    await expect(language).toHaveCount(1);

    await expect(language).toHaveText(home[locale].language);

    await expect(language).toHaveAttribute('href', `/${other}/`);

    await expect(language).toHaveAttribute('hreflang', other);

    await expect(language).toHaveAttribute('lang', other);

    const target = await language.boundingBox();

    expect(target!.width).toBeGreaterThanOrEqual(44);
    expect(target!.height).toBeGreaterThanOrEqual(44);

    await language.click();

    await expect(page).toHaveURL(new RegExp(`/${other}/$`));

    await expect(page.locator('html')).toHaveAttribute('lang', other);

    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(home[other].headline);

    await expect(page).toHaveTitle(home[other].title);
  });
}
