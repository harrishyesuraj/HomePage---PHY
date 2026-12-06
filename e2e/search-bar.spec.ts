/**
 * Playwright end-to-end tests for:
 *  - Part 1: Search bar focus/typing does NOT scroll the page or frost the top bar
 *  - Part 2: Google-style suggestions & history dropdown matches OptionPicker surface
 *
 * Run locally once Playwright & Chromium are installed:
 *   npx playwright install chromium
 *   BASE_URL=http://localhost:3000 npx playwright test e2e/search-bar.spec.ts
 */
import { expect, test } from '@playwright/test';

const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';

const VIEWPORTS = [
  { name: 'desktop', width: 1365, height: 650 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

for (const vp of VIEWPORTS) {
  test.describe(`Search bar scroll stability & dropdown (${vp.name} ${vp.width}x${vp.height})`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test('stays pinned at scrollY=0 on load, click, typing, "/" shortcut, and engine menu toggle', async ({
      page,
    }) => {
      const consoleErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      await page.route('**/api/suggest**', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify(['hello world js', 'hello world python', 'hello world react']),
        });
      });

      await page.goto(BASE_URL, { waitUntil: 'networkidle' });

      const scrollSnapType = await page.evaluate(() => getComputedStyle(document.documentElement).scrollSnapType);
      expect(scrollSnapType).toBe('none');

      const initialScroll = await page.evaluate(() => ({
        y: window.scrollY,
        scrolled: document.documentElement.getAttribute('data-scrolled'),
      }));
      expect(initialScroll.y).toBe(0);
      expect(initialScroll.scrolled).toBe('false');

      const searchInput = page.locator('input[role="combobox"]').first();
      await expect(searchInput).toBeVisible();

      // Click & type without scrolling
      await searchInput.click();
      await searchInput.fill('hello world');
      await page.waitForTimeout(250);

      const afterType = await page.evaluate(() => ({
        y: window.scrollY,
        scrolled: document.documentElement.getAttribute('data-scrolled'),
      }));
      expect(afterType.y).toBe(0);
      expect(afterType.scrolled).toBe('false');

      // Keyboard navigation with ArrowDown/ArrowUp + Escape
      await searchInput.press('ArrowDown');
      await searchInput.press('Escape'); // closes dropdown
      await searchInput.press('Escape'); // clears text
      await expect(searchInput).toHaveValue('');

      // Blur and press "/" shortcut to refocus without scrolling
      await page.locator('body').click({ position: { x: 10, y: 10 } });
      await page.keyboard.press('/');
      await expect(searchInput).toBeFocused();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      // Engine selector open/close stays at scrollY=0
      const engineBtn = page.locator('button[aria-haspopup="listbox"]').first();
      await engineBtn.click();
      const engineMenu = page.locator('[role="listbox"]').first();
      await expect(engineMenu).toBeVisible();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      const engineStyles = await engineMenu.evaluate((el) => {
        const panel = el.closest('[data-dropdown-panel]') || el.parentElement!;
        const cs = getComputedStyle(panel);
        return {
          backgroundColor: cs.backgroundColor,
          borderTopColor: cs.borderTopColor,
          borderTopWidth: cs.borderTopWidth,
          borderRadius: cs.borderRadius,
        };
      });

      await page.keyboard.press('Escape');
      await expect(engineMenu).toBeHidden();
      expect(await page.evaluate(() => window.scrollY)).toBe(0);

      // Compare shared DropdownPanel surface with search suggestions dropdown
      await searchInput.click();
      await searchInput.fill('hello');
      await page.waitForTimeout(250);
      const suggestListbox = page.locator('[role="listbox"]').first();
      if (await suggestListbox.isVisible()) {
        const suggestStyles = await suggestListbox.evaluate((el) => {
          const panel = el.closest('[data-dropdown-panel]') || el.parentElement!;
          const cs = getComputedStyle(panel);
          return {
            backgroundColor: cs.backgroundColor,
            borderTopColor: cs.borderTopColor,
            borderTopWidth: cs.borderTopWidth,
            borderRadius: cs.borderRadius,
          };
        });
        expect(suggestStyles).toEqual(engineStyles);
      }

      // Real scroll down flips data-scrolled="true" and back to "false"
      await page.mouse.wheel(0, 300);
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-scrolled'))).toBe(
        'true',
      );

      await page.evaluate(() => window.scrollTo(0, 0));
      await page.waitForTimeout(200);
      expect(await page.evaluate(() => document.documentElement.getAttribute('data-scrolled'))).toBe(
        'false',
      );

      expect(consoleErrors).toEqual([]);
    });

    test('degrades silently with zero console errors when /api/suggest fails', async ({ page }) => {
      const consoleErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });

      await page.route('**/api/suggest**', async (route) => {
        await route.fulfill({ status: 502, body: 'Bad Gateway' });
      });

      await page.goto(BASE_URL, { waitUntil: 'networkidle' });
      const searchInput = page.locator('input[role="combobox"]').first();
      await searchInput.click();
      await searchInput.fill('offline test');
      await page.waitForTimeout(250);

      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      expect(consoleErrors).toEqual([]);
    });
  });
}
