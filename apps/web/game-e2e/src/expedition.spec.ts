import { expect, test } from '@playwright/test';

const languages = [
  { locale: 'en-US', lang: 'en', message: 'The first expedition is being prepared.' },
  { locale: 'es-MX', lang: 'es', message: 'La primera expedición se está preparando.' },
];

for (const { locale, lang, message } of languages) {
  test.describe(locale, () => {
    test.use({ locale });

    test(
      'renders the expedition announcement through the gateway',
      { tag: ['@game', '@gateway'] },
      async ({ page }) => {
        const errors: string[] = [];

        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (entry) => {
          if (entry.type() === 'error') {
            errors.push(entry.text());
          }
        });

        const response = await page.goto('/play/');

        expect(response?.status()).toBe(200);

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

        await expect(page.locator('canvas')).toBeVisible();

        await expect(page.locator('html')).toHaveAttribute('lang', lang);

        await expect(page.getByRole('heading', { name: 'Void Layer' })).toBeAttached();

        await expect(page.getByText(message)).toBeAttached();

        expect(errors).toEqual([]);
      },
    );
  });
}
