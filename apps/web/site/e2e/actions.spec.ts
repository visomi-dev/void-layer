import { expect, test } from '@playwright/test';

for (const locale of ['en', 'es']) {
  for (const width of [320, 390, 768, 1440]) {
    test(
      `${locale} actions align at ${width}px`,
      { tag: ['@site', '@consent', '@gateway'] },
      async ({ page }, info) => {
        await page.setViewportSize({ width, height: 844 });

        await page.emulateMedia({ reducedMotion: 'reduce' });

        for (const route of ['']) {
          await page.goto(`/${locale}/${route}`);

          await page.evaluate(() => document.fonts.ready);

          // The home offers one action at a time: the hero and closing links to the game and the link to the code.
          const layouts = await page
            .getByRole('main')
            .locator('a[href="/play/"], a[href="https://github.com/visomi-dev/void-layer"]')
            .evaluateAll((actions) =>
              actions.map((action) => {
                const box = action.getBoundingClientRect();
                const parent = action.parentElement!;
                const bounds = parent.getBoundingClientRect();
                const style = getComputedStyle(parent);
                const left = bounds.left + Number.parseFloat(style.paddingLeft);
                const right = bounds.right - Number.parseFloat(style.paddingRight);

                return {
                  hero: action.closest('section') === document.querySelector('main > section'),
                  usableTarget: box.height >= 44 && box.width >= 44,
                  fits: box.left >= left - 1 && box.right <= right + 1,
                  fillsColumn: Math.abs(box.left - left) < 1 && Math.abs(box.right - right) < 1,
                  startsColumn: Math.abs(box.left - left) < 1,
                };
              }),
            );

          expect(layouts).toHaveLength(3);
          expect(layouts.filter((layout) => layout.hero)).toHaveLength(1);

          for (const layout of layouts) {
            expect(layout.usableTarget).toBe(true);
            expect(layout.fits).toBe(true);

            if (layout.hero) {
              expect(width < 640 ? layout.fillsColumn : layout.startsColumn).toBe(true);
            }
          }

          await page.screenshot({
            path: info.outputPath('home-actions.png'),
            fullPage: true,
          });
        }
      },
    );
  }
}
