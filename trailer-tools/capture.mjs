import { chromium } from 'playwright';
import { mkdir, writeFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';

const origin = 'http://127.0.0.1:5173';
const out = process.env.TRAILER_WORK || '/tmp/paper-moon-trailer';
const viewport = { width: 1440, height: 900 };
const browser = await chromium.launch();
const context = await browser.newContext({ viewport });
const teammate = await browser.newContext({ viewport });
const cat = await context.newPage();
const frog = await teammate.newPage();
await mkdir(out, { recursive: true });
const shots = {};
const click = (page, name) => page.getByRole('button', { name, exact: true }).click({ timeout: 18000 });
const ready = (page, selector) => page.locator(selector).first().waitFor({ state: 'visible', timeout: 18000 });

async function cue(name) {
  const response = await fetch('http://127.0.0.1:3000/_trailer/cue', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cue: name }),
  });
  if (!response.ok) throw new Error(name + ': ' + await response.text());
}

async function capture(name, page, seconds = 0, selector) {
  console.log('SHOT', name, await page.title());
  const folder = out + '/' + name;
  await mkdir(folder, { recursive: true });
  let clip;
  if (selector) {
    const box = await page.locator(selector).boundingBox();
    if (box) {
      const x = Math.max(0, Math.floor(box.x - 9));
      const y = Math.max(0, Math.floor(box.y - 9));
      clip = { x, y, width: Math.min(viewport.width - x, Math.ceil(box.width + 18)),
        height: Math.min(viewport.height - y, Math.ceil(box.height + 18)) };
    }
  }
  const start = performance.now();
  let frame = 0;
  do {
    await page.screenshot({ path: folder + '/' + String(frame).padStart(5, '0') + '.jpg',
      type: 'jpeg', quality: 88, clip, timeout: 6000 });
    frame++;
    if (seconds) await wait(Math.max(0, start + frame * 50 - performance.now()));
  } while (seconds && performance.now() < start + seconds * 1000);
  shots[name] = { count: frame, actual: seconds ? (performance.now() - start) / 1000 : 0 };
  console.log('CAPTURED', name, frame);
}

async function account(page, username) {
  await page.goto(origin);
  await click(page, 'Sign In');
  await click(page, 'Create an account');
  await page.getByLabel('Username', { exact: true }).fill(username);
  await page.getByLabel('Password', { exact: true }).fill('sample-account-for-trailer-2026');
  await click(page, 'Sign Up');
  await page.getByRole('button', { name: 'Sign Out', exact: true }).waitFor();
}

async function room(mode) {
  await click(cat, 'Play');
  await click(cat, mode);
  await click(cat, 'Create private room');
  await ready(cat, '[data-code]');
  await frog.goto(cat.url());
  await ready(frog, '[data-seat="1"]');
  await click(cat, 'Ready');
  await click(frog, 'Ready');
  await cat.getByRole('button', { name: 'Start match', exact: true }).waitFor();
}

async function release(page) {
  for (const code of ['ArrowLeft', 'ArrowUp', 'ArrowRight', 'ArrowDown', 'e']) await page.keyboard.up(code);
}

async function move(page, keys, period) {
  for (let i = 0; i < keys.length; i++) {
    await release(page);
    for (const key of keys[i]) await page.keyboard.down(key);
    if (i === 1 || i === 4) await page.keyboard.press('Space');
    await wait(period);
  }
  await release(page);
}

try {
  await cat.goto(origin);
  await ready(cat, '.title-screen');
  await capture('title', cat);
  await account(cat, 'MoonCat');
  await account(frog, 'LilyFrog');

  await click(cat, 'Play');
  await click(cat, 'Saved Solo');
  await ready(cat, 'dialog button[data-option="3"]');
  await cat.locator('dialog button[data-option="3"]').hover();
  await capture('solo-draft', cat, 0);
  await cat.locator('dialog button[data-option="3"]').click();
  await ready(cat, '.game');
  await Promise.all([
    capture('solo-fight', cat, 8, '.game'),
    move(cat, [['ArrowRight'], ['ArrowUp'], ['ArrowLeft'], ['ArrowDown'], ['ArrowRight'], ['ArrowUp']], 1200),
  ]);
  await cue('pact');
  await ready(cat, 'dialog .pact-card');
  await capture('pact', cat, 0);
  await cat.locator('dialog button[data-option]').last().click();
  await cue('solo-end');
  await cat.getByRole('heading', { name: 'Defeat', exact: true }).waitFor({ timeout: 14000 });
  await click(cat, 'Main Menu');

  await room('1v1 Survival');
  await capture('duel-lobby', cat, 0, '.menu-content');
  await click(cat, 'Start match');
  await ready(cat, '[data-online-stage]');
  await ready(frog, '[data-online-stage]');
  await Promise.all([
    capture('duel-fight', cat, 9, '.online-play'),
    move(cat, [['ArrowDown'], ['ArrowRight'], ['ArrowUp'], ['ArrowLeft'], ['ArrowDown'], ['ArrowRight']], 1200),
    move(frog, [['ArrowUp'], ['ArrowLeft'], ['ArrowDown'], ['ArrowRight'], ['ArrowUp'], ['ArrowLeft']], 1200),
  ]);
  await ready(cat, '[data-pick="0"]');
  await ready(frog, '[data-pick="0"]');
  const offers = await Promise.all([cat, frog].map(page => page.locator('[data-pick]').allTextContents()));
  if (JSON.stringify(offers[0]) !== JSON.stringify(offers[1])) throw new Error('Shared draft did not match');
  await Promise.all([
    capture('duel-draft-p1', cat, 0, '[data-draft]'),
    capture('duel-draft-p2', frog, 0, '[data-draft]'),
  ]);
  await cat.locator('[data-pick="0"]').click();
  await frog.locator('[data-pick="1"]').click();
  await ready(cat, '[data-online-stage]');
  await cue('duel-end');
  await cat.getByRole('heading', { name: 'Victory', exact: true }).waitFor({ timeout: 14000 });
  await cat.getByText(/Star Charms ·.*balance/).waitFor();
  await capture('duel-result', cat, 0, '.menu-content');
  await Promise.all([click(cat, 'Main Menu'), click(frog, 'Main Menu')]);

  await room('Duo Survival');
  await click(cat, 'Start match');
  await ready(cat, '[data-online-stage]');
  await cat.getByText(/LilyFrog .*Downed/).waitFor({ timeout: 12000 });
  await Promise.all([
    capture('duo-revive', cat, 6.5, '.online-play'),
    (async () => { await wait(1100); await cat.keyboard.down('e'); await wait(2800); await cat.keyboard.up('e'); })(),
  ]);
  if (!(await cat.locator('[data-fighter="1"]').textContent()).includes('30/100')) throw new Error('Revive did not restore Keroppi');
  await cue('duo-boss');
  await Promise.all([
    capture('duo-boss', cat, 10, '.online-play'),
    move(cat, [['ArrowUp'], ['ArrowRight'], ['ArrowDown'], ['ArrowLeft'], ['ArrowUp'], ['ArrowRight']], 1400),
    move(frog, [['ArrowLeft'], ['ArrowUp'], ['ArrowRight'], ['ArrowDown'], ['ArrowLeft'], ['ArrowUp']], 1400),
  ]);
  await cue('duo-draft');
  await ready(cat, '[data-pick="0"]');
  await capture('duo-draft', cat, 0, '.online-play');
  await cat.locator('[data-pick="0"]').click();
  await frog.locator('[data-pick="0"]').click();
  await cue('duo-end');
  await cat.getByRole('heading', { name: 'Team defeated', exact: true }).waitFor({ timeout: 14000 });
  await cat.getByText(/Star Charms ·.*balance/).waitFor();
  await click(cat, 'Main Menu');
  await click(cat, 'Run History');
  await ready(cat, '.history-row');
  await capture('history', cat, 0, '.account-content');
  await click(cat, 'Main Menu');
  await click(cat, 'Workshop');
  await cat.getByText('Familiar Vitality', { exact: true }).waitFor();
  await capture('workshop', cat, 0, '.account-content');
  await writeFile(out + '/shots.json', JSON.stringify(shots, null, 2));
} catch (error) {
  await Promise.allSettled([cat.screenshot({ path: out + '/debug-cat.png' }), frog.screenshot({ path: out + '/debug-frog.png' })]);
  console.log('CURRENT CAT', (await cat.locator('body').innerText()).slice(0, 1300));
  console.log('CURRENT FROG', (await frog.locator('body').innerText()).slice(0, 1300));
  throw error;
} finally {
  await browser.close();
}
