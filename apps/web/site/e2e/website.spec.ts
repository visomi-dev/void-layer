import { expect, test, type Response } from '@playwright/test';

import { initialScriptBudget } from './support/performance';
import { selectTheme } from './support/theme';

const area = { tag: ['@site-pages', '@i18n', '@gateway'] };

const templateRoutes = ['docs/', 'architecture/', 'blog/', 'blog/rss.xml', 'blog/page/2/'];
const templatePosts = ['/en/blog/introducing-visomi-stack/', '/es/blog/presentacion-de-visomi-stack/'];
const catalogRoutes = ['ui/', 'ui/shell/', 'foundations/', 'button/'];

for (const locale of ['en', 'es']) {
  test(`the ${locale} home presents Void Layer and links to the game on a phone`, area, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });

    await page.goto(`/${locale}/`);

    const heading = page.getByRole('heading', { level: 1 });
    const headline =
      locale === 'en'
        ? 'A tower of 100 floors that holds a whole world'
        : 'Una torre de 100 pisos que guarda un mundo entero';

    await expect(heading).toHaveCount(1);

    await expect(heading).toBeVisible();

    await expect(heading).toHaveAccessibleName(`Void Layer ${headline}`);

    await expect(heading.getByRole('img', { name: 'Void Layer', exact: true })).toBeVisible();

    await expect(page).toHaveTitle(/ · Void Layer$/);

    const play = page
      .getByRole('main')
      .getByRole('link', { name: locale === 'en' ? 'Play the prototype' : 'Jugar el prototipo', exact: true });

    await expect(play).toBeVisible();

    await expect(play).toHaveAttribute('href', '/play/');

    const target = await play.boundingBox();

    expect(target?.height).toBeGreaterThanOrEqual(44);

    await expect(page.getByRole('main').locator('a[href="https://github.com/visomi-dev/void-layer"]')).toHaveCount(2);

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
    expect(html).toMatch(/<meta property="og:title" content="[^"]+ · Void Layer">/);
    expect(html).toMatch(/<meta name="description" content="Void Layer [^"]+">/);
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

  test(`the ${locale} homepage keeps theme, language and error reporting scripts small`, area, async ({ page }) => {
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

    await expect(page.getByRole('heading', { level: 1 })).toHaveAccessibleName(/^Void Layer /);

    const play = page.getByRole('main').getByRole('link', { name: 'Play the prototype', exact: true });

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

        await selectTheme(page, theme);

        await expect(page.locator('html')).toHaveClass(theme === 'dark' ? 'dark' : '');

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

test('home text retains readable contrast in both themes', area, async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });

  await page.goto('/en/');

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
