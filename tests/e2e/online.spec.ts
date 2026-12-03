import { expect, test, type Page } from '@playwright/test';

async function account(page: Page, username: string) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  await page.getByLabel('Username').fill(username);
  await page.getByLabel('Password').fill('Password for a theatre test');
  await page.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
}

test('two accounts can play a split-screen duel, reconnect during a shared draft, and retrieve the result', async ({ browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Online rooms use the integration server.');
  test.setTimeout(75_000);
  const host = await browser.newContext({ viewport: { width: 1024, height: 720 } });
  const guest = await browser.newContext({ viewport: { width: 1024, height: 720 } });
  try {
    const left = await host.newPage();
    const right = await guest.newPage();
    const suffix = Date.now().toString(36);
    await account(left, 'left_' + suffix);
    await account(right, 'right_' + suffix);
    await left.getByRole('button', { name: 'Play', exact: true }).click();
    await left.getByRole('button', { name: '1v1 Survival', exact: true }).click();
    await left.getByRole('button', { name: 'Create private room' }).click();
    await expect(left.locator('[data-code]')).toHaveText(/^[A-Z2-9]{6}$/);
    const invite = new URL(left.url());
    await right.goto(invite.toString());
    await expect(right.locator('[data-seat="1"]')).toContainText('(You)');
    await left.getByRole('button', { name: 'Ready', exact: true }).click();
    await right.getByRole('button', { name: 'Ready', exact: true }).click();
    await left.getByRole('button', { name: 'Start match' }).click();
    for (const page of [left, right]) {
      await expect(page.getByRole('region', { name: 'Online arena' })).toBeVisible();
      expect(await page.locator('canvas').count()).toBe(2);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(1024);
    }
    await expect(left.getByRole('heading', { name: 'P1 · Chococat You' })).toBeVisible();
    await expect(right.getByRole('heading', { name: 'P2 · Keroppi You' })).toBeVisible();
    await left.keyboard.down('ArrowRight');
    await right.keyboard.down('ArrowLeft');
    const first = left.getByRole('heading', { name: 'Choose an upgrade' });
    await expect(first).toBeVisible({ timeout: 37_000 });
    await left.keyboard.up('ArrowRight');
    await right.keyboard.up('ArrowLeft');
    await expect(right.getByRole('heading', { name: 'Choose an upgrade' })).toBeVisible();
    expect(await left.locator('[data-pick]').allTextContents()).toEqual(await right.locator('[data-pick]').allTextContents());
    await right.reload();
    await expect(right.getByRole('heading', { name: 'Choose an upgrade' })).toBeVisible();
    await left.locator('[data-pick]').nth(0).click();
    await right.locator('[data-pick]').nth(1).click();
    await right.getByRole('button', { name: 'Match menu' }).click();
    await right.getByRole('button', { name: 'Confirm leave' }).click();
    await expect(left.getByRole('heading', { name: 'Victory' })).toBeVisible();
    await expect(left.getByText('+0 Star Charms', { exact: false })).toBeVisible();
    await left.getByRole('button', { name: 'Main Menu' }).click();
    await left.getByRole('button', { name: 'Run History' }).click();
    await left.getByRole('button', { name: /Victory · 1v1 Survival/ }).click();
    await expect(left.getByRole('heading', { name: 'Victory' })).toBeVisible();
  } finally { await Promise.all([host.close(), guest.close()]); }
});

test('two accounts revive together in Duo and can continue after a teammate leaves', async ({ browser }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Online rooms use the integration server.');
  const host = await browser.newContext();
  const guest = await browser.newContext();
  try {
    const left = await host.newPage();
    const right = await guest.newPage();
    const suffix = Date.now().toString(36);
    await account(left, 'duo_l_' + suffix);
    await account(right, 'duo_r_' + suffix);
    await left.getByRole('button', { name: 'Play', exact: true }).click();
    await left.getByRole('button', { name: 'Duo Survival', exact: true }).click();
    await left.getByRole('button', { name: 'Create private room' }).click();
    await expect(left.locator('[data-code]')).toHaveText(/^[A-Z2-9]{6}$/);
    await right.goto(left.url());
    await expect(right.locator('[data-seat="1"]')).toContainText('(You)');
    await left.getByRole('button', { name: 'Ready', exact: true }).click();
    await right.getByRole('button', { name: 'Ready', exact: true }).click();
    await left.getByRole('button', { name: 'Start match' }).click();
    await expect(left.locator('[data-fighter="1"]')).toContainText('Downed');
    await expect(right.locator('canvas')).toHaveCount(1);
    await expect(left.getByRole('region', { name: 'Online arena' })).toBeFocused();
    await left.keyboard.down('e');
    await expect(left.locator('[data-fighter="1"]')).toContainText('30/100 HP', { timeout: 5000 });
    await left.keyboard.up('e');
    await expect(right.locator('[data-fighter="1"]')).toContainText('30/100 HP');
    await left.getByRole('button', { name: 'Match menu' }).click();
    await left.getByRole('button', { name: 'Confirm leave' }).click();
    await expect(right.locator('[data-fighter="0"]')).toContainText('Spectating');
    await expect(right.getByRole('region', { name: 'Online arena' })).toBeVisible();
    await right.getByRole('button', { name: 'Match menu' }).click();
    await right.getByRole('button', { name: 'Confirm leave' }).click();
    await expect(right.getByRole('heading', { name: 'Abandoned' })).toBeVisible();
    await expect(right.getByText('+0 Star Charms', { exact: false })).toBeVisible();
  } finally { await Promise.all([host.close(), guest.close()]); }
});
