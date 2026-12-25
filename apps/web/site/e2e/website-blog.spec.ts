import { expect, test } from '@playwright/test';

// The template blog and its Visomi Stack introduction stay in the repository without public routes.
const area = { tag: '@blog' };
const editions = [
  { locale: 'en', slug: 'introducing-visomi-stack' },
  { locale: 'es', slug: 'presentacion-de-visomi-stack' },
] as const;

for (const { locale, slug } of editions) {
  test(`the ${locale} blog, its feed and the template introduction are not served`, area, async ({ request }) => {
    for (const suffix of ['', 'page/2/', 'rss.xml', 'rss.xml/', `${slug}/`]) {
      const path = `/${locale}/blog/${suffix}`;
      const response = await request.get(path);
      const body = await response.text();

      expect(response.status(), path).toBe(404);
      expect(body, path).not.toContain('Visomi Stack');
    }
  });

  test(`the ${locale} home offers no blog link or feed`, area, async ({ page }) => {
    await page.goto(`/${locale}/`);

    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    await expect(page.getByRole('link', { name: 'Blog' })).toHaveCount(0);

    await expect(page.locator('a[href*="/blog"]')).toHaveCount(0);

    await expect(page.locator('head link[type="application/rss+xml"]')).toHaveCount(0);
  });
}

test('the sitemap lists no blog address', area, async ({ request }) => {
  const response = await request.get('/sitemap.xml');
  const sitemap = await response.text();

  expect(response.status()).toBe(200);
  expect(sitemap).toContain('<loc>https://void-layer.visomi.dev/en/</loc>');
  expect(sitemap).not.toMatch(/blog|visomi-stack/);
});
