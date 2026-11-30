import { expect, test, type Page } from '@playwright/test';

async function expectNoScroll(page: Page) {
  expect(await page.evaluate(() => {
    const viewport = document.documentElement;
    return [viewport.scrollWidth - viewport.clientWidth, viewport.scrollHeight - viewport.clientHeight];
  })).toEqual([0, 0]);
}

test('guest can enter Solo Practice with a keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Midnight Observatory' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Choose a mode' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solo Practice', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Enter');
  const arena = page.getByRole('region', { name: 'Observatory arena' });
  await expect(arena).toBeFocused();
  await expect(arena.locator('canvas')).toBeVisible();
  await expectNoScroll(page);
});

