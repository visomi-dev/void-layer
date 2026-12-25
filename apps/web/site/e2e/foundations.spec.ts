import { expect, test } from '@playwright/test';

const area = { tag: ['@site', '@i18n'] };

function route(locale = 'en') {
  return `/${locale}/`;
}

// The home page has its own header and one palette; the privacy page keeps the shared header and theme control.
function sharedRoute(locale = 'en') {
  return `/${locale}/privacy/`;
}

const headlines = {
  en: 'You are reborn before a hundred-floor tower',
  es: 'Renaces frente a una torre de cien pisos',
} as const;

test('shows a localized 404 with the foundations theme and a working way home on mobile', area, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });

  await page.emulateMedia({ colorScheme: 'light' });

  const response = await page.goto('/es/missing-review-page/');

  expect(response?.status()).toBe(404);

  await expect(page.locator('html')).toHaveAttribute('lang', 'es');

  const brand = page.getByRole('banner').getByRole('link', { name: 'Void Layer' }).locator('img:visible');

  await expect(brand).toHaveAttribute('src', /isotype-small\.[^/]+\.svg$/);

  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página no encontrada');

  await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Manrope/);

  const theme = page.getByRole('button', { name: 'Modo oscuro' });

  await expect(theme).toBeEnabled();

  await theme.focus();

  await page.keyboard.press('Enter');

  await expect(theme).toHaveAttribute('aria-pressed', 'true');

  await expect(brand).toHaveAttribute('src', /isotype-small-dark\.[^/]+\.svg$/);

  const fitsViewport = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

  expect(fitsViewport).toBe(true);

  await page.getByRole('link', { name: 'Ir al inicio' }).click();

  await expect(page).toHaveURL(/\/es\/$/);
});

for (const locale of ['en', 'es'] as const) {
  test(`renders ${locale} through Express and loads assets without errors`, area, async ({ page, request }, info) => {
    const path = route(locale);
    const response = await request.get(path);
    const markup = await response.text();

    expect(response.status()).toBe(200);
    expect(markup).toContain(`<html lang="${locale}"`);
    expect(markup).toContain(headlines[locale]);
    const errors: string[] = [];

    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') {
        errors.push(message.text());
      }
    });

    await page.goto(path);

    await expect(page.getByRole('heading', { level: 1 })).toHaveText(headlines[locale]);

    await page.evaluate(() => document.fonts.ready);

    await expect(page.locator('body')).toHaveCSS('font-family', /^"Alegreya Sans"/);

    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /^Grenze/);

    const loaded = await page.evaluate(() =>
      [...document.fonts].filter((font) => font.status === 'loaded').map((font) => font.family.replaceAll('"', '')),
    );

    expect(loaded).toEqual(expect.arrayContaining(['Alegreya Sans', 'Grenze']));

    await page.reload();

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Pages with the shared header keep the shared typefaces.
    await page.goto(sharedRoute(locale));

    await page.evaluate(() => document.fonts.ready);

    await expect(page.locator('body')).toHaveCSS('font-family', /Inter/);

    await expect(page.getByRole('heading', { level: 1 })).toHaveCSS('font-family', /Manrope/);

    expect(errors).toEqual([]);
    expect(response.headers()['content-security-policy']).toContain("script-src 'self'");
    expect(response.headers()['content-security-policy']).not.toContain("'unsafe-inline'");
    const missing0 = await request.get('/api/missing');

    expect(missing0.status()).toBe(404);
    const missing1 = await request.get('/es/missing');

    expect(missing1.status()).toBe(404);
    const missing2 = await request.get('/missing/');

    expect(missing2.status()).toBe(404);

    await page.screenshot({
      path: info.outputPath(`foundations-${locale}-desktop.png`),
      fullPage: true,
      animations: 'disabled',
    });
  });
}

test('serves the site manifest and its four brand icons', area, async ({ page, request }) => {
  await page.goto(route());

  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', '/manifest.webmanifest');

  const response = await request.get('/manifest.webmanifest');

  expect(response.ok()).toBe(true);
  expect(response.headers()['content-type']).toContain('application/manifest+json');
  const manifest = await response.json();

  expect(manifest.name).toBe('Void Layer');
  expect(manifest.icons).toEqual([
    { src: expect.stringMatching(/\/icon-192\.[^/]+\.png$/), sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: expect.stringMatching(/\/icon-512\.[^/]+\.png$/), sizes: '512x512', type: 'image/png', purpose: 'any' },
    {
      src: expect.stringMatching(/\/icon-maskable-192\.[^/]+\.png$/),
      sizes: '192x192',
      type: 'image/png',
      purpose: 'maskable',
    },
    {
      src: expect.stringMatching(/\/icon-maskable-512\.[^/]+\.png$/),
      sizes: '512x512',
      type: 'image/png',
      purpose: 'maskable',
    },
  ]);

  for (const { src, sizes } of manifest.icons) {
    const icon = await request.get(src);

    expect(icon.ok()).toBe(true);
    expect(icon.headers()['content-type']).toContain('image/png');
    const bytes = await icon.body();

    expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`).toBe(sizes);
  }
});

test('remembers explicit themes and follows system changes only in system mode', area, async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });

  await page.addInitScript(() => {
    if (!localStorage.getItem('visomi.theme')) {
      localStorage.setItem('visomi.theme', 'dark');
    }
  });

  await page.goto('/en/button/');

  const control = page.locator('[data-theme-select]');

  await expect(page.locator('html')).toHaveClass('dark');

  await expect(control).toHaveValue('dark');

  await control.selectOption('light');

  await expect(page.locator('html')).not.toHaveClass('dark');

  await page.emulateMedia({ colorScheme: 'dark' });

  await expect(page.locator('html')).not.toHaveClass('dark');

  await control.selectOption('system');

  await expect(page.locator('html')).toHaveClass('dark');

  await page.emulateMedia({ colorScheme: 'light' });

  await expect(page.locator('html')).not.toHaveClass('dark');

  await control.selectOption('dark');

  const stored = await page.evaluate(() => localStorage.getItem('visomi.theme'));

  expect(stored).toBe('dark');

  await page.reload();

  await expect(control).toHaveValue('dark');
});

test('keeps theme controls usable when storage is blocked', area, async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      get() {
        throw new Error('synthetic_storage_blocked');
      },
    });
  });

  await page.emulateMedia({ colorScheme: 'dark' });

  await page.goto(sharedRoute());

  await expect(page.locator('html')).toHaveClass('dark');

  await page.getByRole('button', { name: 'Dark theme', exact: true }).click();

  await expect(page.locator('html')).not.toHaveClass('dark');
});

test('supports keyboard focus, reduced motion and a narrow viewport', area, async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });

  await page.goto(sharedRoute('es'));

  await page.keyboard.press('Tab');

  await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused();

  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');

  const overflowing = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

  expect(overflowing).toBe(false);

  const switcher = page.getByRole('button', { name: 'Tema oscuro', exact: true });

  await expect(switcher).toBeEnabled();

  await switcher.focus();

  await expect(switcher).toHaveCSS('outline-style', 'solid');

  await expect(switcher.locator('svg').first()).toHaveCSS('animation-name', 'none');

  await page.evaluate(() => document.fonts.ready);

  await page.screenshot({
    path: info.outputPath('foundations-es-mobile-dark.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('the home supports keyboard focus, reduced motion and a narrow viewport', area, async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });

  await page.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'dark' });

  await page.goto(route('es'));

  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

  // The home page keeps its single palette whatever the system prefers.
  await expect(page.locator('html')).toHaveClass('');

  await page.keyboard.press('Tab');

  const skip = page.getByRole('link', { name: 'Saltar al contenido' });

  await expect(skip).toBeFocused();

  await expect(skip).toBeInViewport({ ratio: 1 });

  await expect(skip).toHaveCSS('outline-style', 'solid');

  await expect(page.locator('html')).toHaveCSS('scroll-behavior', 'auto');

  const overflowing = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);

  expect(overflowing).toBe(false);

  await page.keyboard.press('Tab');

  // The header brand link comes next, then the language link.
  await page.keyboard.press('Tab');

  const language = page.locator('[data-site-header]').getByRole('link', { name: 'English', exact: true });

  await expect(language).toBeFocused();

  await expect(language).toHaveCSS('outline-style', 'solid');

  const running = await page.evaluate(() => document.getAnimations().length);

  expect(running).toBe(0);

  await page.evaluate(() => document.fonts.ready);

  await page.screenshot({
    path: info.outputPath('foundations-es-mobile-home.png'),
    fullPage: true,
    animations: 'disabled',
  });
});

test('serves readable content with JavaScript disabled', area, async ({ browser }, info) => {
  const context = await browser.newContext({ javaScriptEnabled: false, baseURL: info.project.use.baseURL });

  try {
    const page = await context.newPage();

    await page.goto(route('es'));

    await expect(page.getByRole('heading', { level: 1, name: headlines.es, exact: true })).toBeVisible();

    await expect(page.getByRole('main').getByRole('img', { name: 'Void Layer', exact: true })).toBeVisible();
  } finally {
    await context.close();
  }
});

test('uses the system preference when the stored theme is invalid', area, async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('visomi.theme', 'invalid'));

  await page.emulateMedia({ colorScheme: 'dark' });

  await page.goto(sharedRoute());

  await expect(page.locator('html')).toHaveClass('dark');

  const switcher = page.getByRole('button', { name: 'Dark theme', exact: true });

  await expect(switcher).toHaveAttribute('aria-pressed', 'true');

  await page.emulateMedia({ colorScheme: 'light' });

  await expect(switcher).toHaveAttribute('aria-pressed', 'false');
});
