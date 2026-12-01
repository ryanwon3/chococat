import { randomBytes } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const testPassword = 'Observatory test password';
async function register(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.getByRole('button', { name: 'Create an account' }).click();
  const username = 'Star_' + randomBytes(4).toString('hex');
  await page.getByRole('textbox', { name: 'Username' }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign Up', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
  return username;
}

test('guest practice still works when the account API is unavailable', async ({ page }) => {
  await page.route('**/api/me', route => route.abort());
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Solo Practice', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Observatory arena' })).toBeVisible();
});

test('Saved Solo reconnects, awards Charms, and carries a purchased rank into the next run', async ({ page }) => {
  test.skip(!process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL for Phase 2 browser integration.');
  await page.setViewportSize({ width: 1024, height: 720 });
  const username = await register(page);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign Out' })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Saved Solo', exact: true }).click();
  await expect(page.getByRole('dialog', { name: 'Choose a Pact' })).toBeVisible();
  const choices = await page.getByRole('dialog', { name: 'Choose a Pact' }).getByRole('button').allTextContents();
  await page.reload();
  const draft = page.getByRole('dialog', { name: 'Choose a Pact' });
  await expect(draft).toBeVisible();
  expect(await draft.getByRole('button').allTextContents()).toEqual(choices);
  await draft.getByRole('button', { name: /Take Supplies/ }).click();
  await expect(page.getByRole('heading', { name: 'Victory' })).toBeVisible();
  await expect(page.getByText('+11 Star Charms', { exact: true })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Weapon performance' })).toContainText('Comet Thread');
  await page.reload();
  await expect(page.getByText('+11 Star Charms', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Workshop', exact: true }).click();
  await page.getByRole('button', { name: 'Buy Familiar Vitality' }).click();
  await expect(page.getByText('6 Star Charms', { exact: true })).toBeVisible();
  await expect(page.getByText('Rank 1 / 3', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Main Menu' }).click();
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await page.getByRole('button', { name: 'Sign In', exact: true }).click();
  await page.getByRole('textbox', { name: 'Username' }).fill(username.toLowerCase());
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign In', exact: true }).press('Enter');
  await page.getByRole('button', { name: 'Run History' }).click();
  await page.getByRole('button', { name: /Victory/ }).click();
  await expect(page.getByText('+11 Star Charms', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Play Again' }).click();
  await expect(page.getByText('110 / 110 HP', { exact: true })).toBeVisible();
});
