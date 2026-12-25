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
