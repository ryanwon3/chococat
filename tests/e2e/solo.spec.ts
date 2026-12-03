import { pilotRun } from '../sim/pilot';
import { expect, test, type Page } from '@playwright/test';

async function startSolo(page: Page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.getByRole('button', { name: 'Solo Practice', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Observatory arena' })).toBeFocused();
}

async function expectNoScroll(page: Page) {
  expect(await page.evaluate(() => {
    const viewport = document.documentElement;
    return [viewport.scrollWidth - viewport.clientWidth, viewport.scrollHeight - viewport.clientHeight];
  })).toEqual([0, 0]);
}

test('guest can enter Solo Practice with a keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Paper Moon Theatre' })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Play', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { name: 'Choose a mode' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Solo Practice', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Saved Solo', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: '1v1 Survival', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Duo Survival', exact: true })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Back' })).toBeFocused();
  for (let step = 0; step < 4; step++) await page.keyboard.press('Shift+Tab');
  await expect(page.getByRole('button', { name: 'Solo Practice', exact: true })).toBeFocused();
  await page.keyboard.press('Enter');
  const arena = page.getByRole('region', { name: 'Observatory arena' });
  await expect(arena).toBeFocused();
  await expect(arena.locator('canvas')).toBeVisible();
  await expectNoScroll(page);
});

test('signed-in players get Saved Solo as the default mode', async ({ page }) => {
  await page.route('**/api/me', route => route.fulfill({ json: { username: 'TestPlayer' } }));
  await page.route('**/api/saved-solo/active', route => route.fulfill({ json: { runId: null } }));
  await page.goto('/');
  await expect(page.getByRole('button', { name: 'Run History' })).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Saved Solo', exact: true })).toBeFocused();
  await expect(page.getByText('Save results to Run History', { exact: false })).toBeVisible();
  await expect(page.getByText('Results are temporary.', { exact: false })).toBeVisible();
});

test('Solo pause and replay work through the UI', async ({ page }) => {
  await startSolo(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Resume' })).toBeFocused();
  await page.getByRole('button', { name: 'Leave Run' }).click();
  await expect(page.getByRole('heading', { name: 'Leave this run?' })).toBeVisible();
  await page.getByRole('button', { name: 'Keep Playing' }).click();
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Leave Run' }).click();
  await page.getByRole('button', { name: 'Confirm Leave' }).click();
  await expect(page.getByRole('heading', { name: 'Abandoned' })).toBeVisible();
  await page.getByRole('button', { name: 'Play Again' }).click();
  await expect(page.getByRole('region', { name: 'Observatory arena' })).toBeFocused();
  await expect(page.getByRole('meter', { name: 'Health' })).toHaveAttribute('value', '100');
  await expect(page.getByLabel('Run clock')).toHaveText('0:00');
  await expect(page.getByText('100 / 100 HP')).toBeVisible();
});

for (const [width, height] of [[1024, 720], [1440, 900]]) {
  test(`guest HUD fits a desktop viewport at ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await startSolo(page);
    await expect(page.getByRole('meter', { name: 'Health' })).toBeVisible();
    await expect(page.getByRole('meter', { name: 'Stardust XP' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    const bounds = await page.locator('canvas').boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(height);
    expect(bounds!.width / bounds!.height).toBeCloseTo(1.5, 1);
    await expectNoScroll(page);
  });
}

test('hiding the page pauses the active run until Resume', async ({ page }) => {
  await startSolo(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.evaluate(() => {
    Reflect.deleteProperty(document, 'hidden');
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByRole('region', { name: 'Observatory arena' })).toBeFocused();
});

type TestWindow = Window & { advanceFrames?(count: number): void };

async function installRunClock(page: Page, seed: number) {
  await page.addInitScript((runSeed) => {
    // Control only the browser's random seed and frame delivery. The game receives normal keyboard and mouse input.
    const nativeRandom = crypto.getRandomValues.bind(crypto);
    crypto.getRandomValues = ((array: ArrayBufferView) => {
      if (array instanceof Uint32Array && array.length === 1) {
        array[0] = runSeed;
        return array;
      }
      return nativeRandom(array);
    }) as typeof crypto.getRandomValues;
    let pending: FrameRequestCallback | undefined;
    let time = 0;
    window.requestAnimationFrame = callback => {
      pending = callback;
      return 1;
    };
    (window as TestWindow).advanceFrames = count => {
      for (let frame = 0; frame < count; frame++) {
        const callback = pending;
        pending = undefined;
        time += 1000 / 60;
        callback?.(time);
      }
    };
  }, seed);
}

function advance(page: Page, count: number) {
  return page.evaluate(frames => (window as TestWindow).advanceFrames!(frames), count);
}


type AvatarDraws = { arena: string[]; summary: string[] };
type AvatarTestWindow = Window & { avatarDraws: AvatarDraws };

async function traceAvatars(page: Page) {
  await page.addInitScript(() => {
    const draws: AvatarDraws = { arena: [], summary: [] };
    (window as unknown as AvatarTestWindow).avatarDraws = draws;
    const drawImage = CanvasRenderingContext2D.prototype.drawImage;
    CanvasRenderingContext2D.prototype.drawImage = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
      const [image, x, y] = args;
      if (image instanceof HTMLImageElement && args.length === 9) {
        const cells = this.canvas.classList.contains('summary-avatar') ? draws.summary : draws.arena;
        const cell = `${x},${y}`;
        if (cells.at(-1) !== cell) cells.push(cell);
      }
      Reflect.apply(drawImage, this, args);
    };
  });
}

function avatarDraws(page: Page, target: keyof AvatarDraws) {
  return page.evaluate(which => (window as unknown as AvatarTestWindow).avatarDraws[which], target);
}

test('Chococat blinks, alternates walk poses, and freezes its pose while paused', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await installRunClock(page, 56);
  await traceAvatars(page);
  await startSolo(page);
  await expect.poll(async () => {
    await advance(page, 1);
    return (await avatarDraws(page, 'arena')).at(-1);
  }).toBe('0,0');
  await page.keyboard.down('KeyD');
  await advance(page, 1);
  expect((await avatarDraws(page, 'arena')).at(-1)).toBe('313,0');
  await advance(page, 12);
  expect((await avatarDraws(page, 'arena')).at(-1)).toBe('627,0');

  await page.keyboard.press('Escape');
  await page.keyboard.up('KeyD');
  await expect(page.getByRole('heading', { name: 'Paused' })).toBeVisible();
  const pausedDraws = await avatarDraws(page, 'arena');
  await advance(page, 180);
  expect(await avatarDraws(page, 'arena')).toEqual(pausedDraws);
  await page.getByRole('button', { name: 'Resume' }).click();
  await advance(page, 2);
  expect((await avatarDraws(page, 'arena')).at(-1)).toBe('0,0');
  await advance(page, 150);
  expect(await avatarDraws(page, 'arena')).toContain('0,313');

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.keyboard.down('KeyD');
  await advance(page, 8);
  expect((await avatarDraws(page, 'arena')).at(-1)).toBe('0,0');
  await page.keyboard.up('KeyD');
});

test('a complete guest run reaches Defeat and reload clears the result', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await installRunClock(page, 56);
  await traceAvatars(page);
  await startSolo(page);
  const draft = page.getByRole('dialog', { name: 'Choose an upgrade' });
  const result = page.getByRole('heading', { name: 'Defeat' });
  for (let i = 0; i < 60 && !await result.isVisible(); i++) {
    await advance(page, 240);
    if (await draft.isVisible()) await page.keyboard.press('1');
  }
  await expect(result).toBeVisible();
  await advance(page, 1);
  expect(await avatarDraws(page, 'arena')).toContain('313,313');
  await expect(page.getByText('This practice result is temporary.', { exact: false })).toBeVisible();
  expect(await avatarDraws(page, 'summary')).toEqual(['627,313']);
  await expect(page.getByText('Time survived', { exact: true })).toBeVisible();
  await expect(page.getByText('Bosses defeated', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Paper Moon Theatre' })).toBeVisible();
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0]);
});

test('new weapon drafts show distinct options and add the selected slot', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 720 });
  await installRunClock(page, 56);
  await startSolo(page);
  await advance(page, 1);
  const draft = page.getByRole('dialog', { name: 'Choose an upgrade' });
  await page.keyboard.down('KeyD');
  await advance(page, 95);
  await page.keyboard.up('KeyD');
  for (let i = 0; i < 40 && !await draft.isVisible(); i++) await advance(page, 240);
  await expect(draft).toBeVisible();
  await expect(draft.getByRole('button')).toHaveCount(3);
  await expect(draft.getByText('New weapon · 1/5')).toHaveCount(2);
  await expect(draft.getByRole('button').first()).toBeFocused();
  const weapon = await draft.getByRole('button').first().locator('strong').textContent();
  await draft.getByRole('button').first().click();
  await expect(draft).toBeHidden();
  await advance(page, 1);
  await expect(page.getByLabel('Current upgrades')).toContainText(weapon!);
  await expect(page.getByText('Empty weapon slot', { exact: true })).toHaveCount(1);
});

test('a seeded Frost and Impact run clears the full observatory and can replay', async ({ page }) => {
  test.setTimeout(100_000);
  await page.setViewportSize({ width: 1024, height: 720 });
  await installRunClock(page, 82);
  const { run, actions } = pilotRun(82, 'frost', true);
  expect(run.summary?.outcome).toBe('victory');
  await startSolo(page);
  await advance(page, 1);
  for (let offset = 0; offset < actions.length; offset += 160) {
    await page.evaluate(sequence => {
      const frame = (window as TestWindow).advanceFrames!;
      const emit = (type: 'keydown' | 'keyup', code: string, key = '') =>
        window.dispatchEvent(new KeyboardEvent(type, { code, key, bubbles: true, cancelable: true }));
      for (const action of sequence) {
        if ('pick' in action) {
          emit('keydown', 'Digit' + action.pick, String(action.pick));
          frame(1);
          continue;
        }
        const { moveX, moveY, dashPressed } = action.motion;
        const held = [moveX > 0 ? 'KeyD' : moveX < 0 ? 'KeyA' : '',
          moveY > 0 ? 'KeyS' : moveY < 0 ? 'KeyW' : '', dashPressed ? 'Space' : ''].filter(Boolean);
        for (const code of held) emit('keydown', code);
        frame(action.frames);
        for (const code of held) emit('keyup', code);
      }
    }, actions.slice(offset, offset + 160));
  }
  await expect(page.getByRole('heading', { name: 'Victory', exact: true })).toBeVisible();
  await expect(page.getByText('Ink Moon', { exact: true })).toBeVisible();
  const performance = page.getByRole('list', { name: 'Weapon performance' });
  await expect(performance).toContainText('Frost Chime');
  await expect(performance).toContainText('Starfall Needle');
  await expect(page.getByText('Minibosses defeated', { exact: true }).locator('..')).toContainText('3');
  await page.getByRole('button', { name: 'Play Again' }).click();
  await expect(page.getByLabel('Run clock')).toHaveText('0:00');
  await expect(page.getByText('Empty weapon slot', { exact: true })).toHaveCount(2);
});
