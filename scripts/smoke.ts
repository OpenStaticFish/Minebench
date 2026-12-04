/**
 * End-to-end smoke test. Drives the real page in headless Chromium the way a
 * player would (click Play, look, walk, fly, break, place, palette, pause,
 * settings, screenshot, reload) and checks that the game reacted.
 *
 *   bun run smoke
 *
 * Needs a Chromium that Playwright can launch: run `bunx playwright install
 * chromium` once, or point CHROME_PATH at an installed Chrome.
 */
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { launchBrowser, serve } from './browser';

const SEED = 'smoke-test';
const READY_TIMEOUT = 180_000;
const STEP_TIMEOUT = 15_000;

let passed = 0;
function check(condition: unknown, message: string): void {
  if (!condition) throw new Error(`Check failed: ${message}`);
  passed++;
  console.log(`  ok   ${message}`);
}

async function main(): Promise<void> {
  const server = await serve();
  const browser = await launchBrowser();
  const tempDir = await mkdtemp(path.join(os.tmpdir(), 'loamlight-smoke-'));
  const errors: string[] = [];
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (error) => errors.push(`page error: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console error: ${message.text()}`);
    });

    const api = <T>(fn: () => T): Promise<T> => page.evaluate(fn);
    const state = (): Promise<string> => api(() => window.loamlight!.state());
    const player = () => api(() => window.loamlight!.player());
    const blockAt = (x: number, y: number, z: number): Promise<number> =>
      page.evaluate(([bx, by, bz]) => window.loamlight!.blockAt(bx, by, bz), [x, y, z]);
    const waitState = (expected: string): Promise<unknown> =>
      page.waitForFunction((want) => window.loamlight?.state() === want, expected, { timeout: STEP_TIMEOUT });
    const settle = (ms = 150): Promise<void> => page.waitForTimeout(ms);
    // Mouse input is dispatched as DOM events. Under pointer lock a real mouse
    // only produces relative movement, while the automation API moves the
    // cursor to absolute positions that the browser then cancels out (or turns
    // into bogus jumps), so relative motion and button presses are sent directly.
    const look = (dx: number, dy: number): Promise<void> =>
      page.evaluate(([x, y]) => {
        document.dispatchEvent(new MouseEvent('mousemove', { movementX: x, movementY: y }));
      }, [dx, dy]);
    const click = (button: number): Promise<void> =>
      page.evaluate((b) => {
        document.dispatchEvent(new MouseEvent('mousedown', { button: b }));
        document.dispatchEvent(new MouseEvent('mouseup', { button: b }));
      }, button);
    const scroll = (deltaY: number): Promise<void> =>
      page.evaluate((dy) => {
        document.dispatchEvent(new WheelEvent('wheel', { deltaY: dy, cancelable: true }));
      }, deltaY);

    console.log(`Smoke test against ${server.url} (seed "${SEED}")`);

    // ---- menu --------------------------------------------------------------
    await page.goto(`${server.url}?seed=${SEED}`);
    await page.waitForFunction(() => window.loamlight?.menuReady() === true, null, { timeout: READY_TIMEOUT, polling: 250 });
    check((await page.textContent('.brand-name'))?.trim() === 'Loamlight', 'menu shows the game title');
    check(await page.isEnabled('#btn-play'), 'Play is enabled once the spawn area is meshed');
    check((await state()) === 'menu', 'game starts on the main menu');

    // ---- enter play --------------------------------------------------------
    await page.click('#btn-play');
    await waitState('playing');
    check(true, 'clicking Play enters the game');
    const locked = await api(() => document.pointerLockElement?.id === 'game');
    console.log(`       pointer lock ${locked ? 'acquired' : 'NOT acquired (browser refused it)'}`);
    check(await page.isVisible('#hotbar'), 'HUD hotbar is visible while playing');
    check(await page.isVisible('.crosshair'), 'crosshair is visible while playing');
    await page.waitForFunction(() => window.loamlight?.worldReady() === true, null, { timeout: READY_TIMEOUT, polling: 250 });
    await settle(500);
    check((await player()).onGround, 'player stands on the generated terrain');

    // ---- look and move -----------------------------------------------------
    const before = await player();
    check(Math.abs(before.pitch + 0.1) < 0.01, 'the camera starts level, facing the chosen view');
    await look(120, 0);
    await settle();
    const turned = await player();
    check(turned.yaw < before.yaw - 0.05, 'moving the mouse right turns the camera right');

    await page.keyboard.down('KeyW');
    await settle(900);
    await page.keyboard.up('KeyW');
    await settle(300);
    const walked = await player();
    const moved = Math.hypot(walked.x - turned.x, walked.z - turned.z);
    check(moved > 1, `W walks forward (moved ${moved.toFixed(2)} blocks)`);

    // ---- break and place ---------------------------------------------------
    await look(0, 200);
    await settle();
    const target = await api(() => window.loamlight!.target());
    check(target !== null, 'looking down at the ground targets a block');
    if (!target) throw new Error('no target');
    const original = target.block;
    check(original !== 0, `target is a solid block (id ${original})`);

    await click(0);
    await settle(400);
    check((await blockAt(target.x, target.y, target.z)) === 0, 'left click breaks the targeted block');

    await click(2);
    await settle(400);
    check((await blockAt(target.x, target.y, target.z)) === 1, 'right click places the selected block (grass)');

    // ---- hotbar ------------------------------------------------------------
    await page.keyboard.press('Digit3');
    check((await page.getAttribute('.slot.selected', 'aria-label'))?.includes('Stone') === true, 'number keys select a hotbar slot');
    await scroll(100);
    await settle();
    check((await page.getAttribute('.slot.selected', 'aria-label'))?.includes('Sand') === true, 'the wheel moves the selection');
    await page.keyboard.press('Digit1');

    // ---- flight ------------------------------------------------------------
    await page.keyboard.press('KeyF');
    await settle();
    check((await player()).flying, 'F toggles flight on');
    check((await page.textContent('#hud-mode-text')) === 'Flying', 'HUD shows the flying state');
    const ground = (await player()).y;
    await page.keyboard.down('Space');
    await settle(700);
    await page.keyboard.up('Space');
    check((await player()).y > ground + 2, 'Space rises while flying');
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => window.loamlight?.player().onGround === true, null, { timeout: STEP_TIMEOUT });
    check(!(await player()).flying, 'F toggles flight off and the player falls back to the ground');

    // ---- double-tap flight and the placement rule --------------------------
    // Two presses in quick succession. They are dispatched together because
    // software rendering makes each automation round-trip slower than the
    // game's 300 ms double-tap window.
    await page.evaluate(() => {
      for (let i = 0; i < 2; i++) {
        window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
        window.dispatchEvent(new KeyboardEvent('keyup', { code: 'Space' }));
      }
    });
    await settle();
    check((await player()).flying, 'double-tapping Space toggles flight');
    await page.keyboard.press('KeyF');
    await page.waitForFunction(() => window.loamlight?.player().onGround === true, null, { timeout: STEP_TIMEOUT });

    // Look straight down (the game ignores single mouse jumps over 400 px).
    for (let i = 0; i < 3; i++) await look(0, 300);
    await settle();
    const underfoot = await api(() => window.loamlight!.target());
    check(underfoot !== null, 'looking straight down targets the block underfoot');
    if (!underfoot) throw new Error('no target underfoot');
    const body = { x: underfoot.x, y: underfoot.y + 1, z: underfoot.z };
    const standing = await player();
    check(
      Math.floor(standing.x) === body.x && Math.floor(standing.y) === body.y && Math.floor(standing.z) === body.z,
      'the cell above that block is the one the player is standing in',
    );
    await click(2);
    await settle(400);
    check((await blockAt(body.x, body.y, body.z)) === 0, 'a block cannot be placed inside the player');

    // ---- palette -----------------------------------------------------------
    await page.keyboard.press('KeyE');
    await waitState('palette');
    check(true, 'E opens the block palette');
    await page.getByRole('button', { name: 'Brick', exact: true }).click();
    await waitState('playing');
    check((await page.getAttribute('.slot.selected', 'aria-label'))?.includes('Brick') === true, 'picking a block fills the selected slot');

    // ---- pause and settings ------------------------------------------------
    await page.keyboard.press('Escape');
    await waitState('paused');
    check(true, 'Esc pauses the game');
    check(await page.isVisible('#btn-resume'), 'pause menu offers Resume');
    const chunksBefore = (await api(() => window.loamlight!.stats())).chunks;

    await page.click('#btn-pause-settings');
    await page.locator('#set-viewDistance').fill('5');
    await page.locator('#set-sensitivity').fill('2');
    await page.locator('#set-fov').fill('90');
    check((await page.textContent('#out-viewDistance')) === '5 chunks', 'view distance slider updates its readout');
    await page.click('#panel-close');
    await page.waitForFunction(() => (window.loamlight?.stats().pending ?? 1) === 0, null, { timeout: READY_TIMEOUT, polling: 250 });
    const after = await api(() => window.loamlight!.stats());
    check(after.chunks < chunksBefore, `lowering the view distance loads fewer chunks (${chunksBefore} -> ${after.chunks})`);

    await page.click('#btn-resume');
    await waitState('playing');
    check(true, 'Resume returns to the game');

    // ---- screenshot --------------------------------------------------------
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: STEP_TIMEOUT }), page.keyboard.press('KeyP')]);
    const shotFile = path.join(tempDir, download.suggestedFilename());
    await download.saveAs(shotFile);
    const png = await readFile(shotFile);
    check(png.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'P downloads a PNG of the frame');
    check(png.length > 100_000, `the screenshot has real image content (${(png.length / 1024).toFixed(0)} kB)`);

    // ---- persistence -------------------------------------------------------
    await page.reload();
    await page.waitForFunction(() => window.loamlight?.menuReady() === true, null, { timeout: READY_TIMEOUT, polling: 250 });
    await page.click('#btn-play');
    await waitState('playing');
    await page.waitForFunction(() => window.loamlight?.worldReady() === true, null, { timeout: READY_TIMEOUT, polling: 250 });
    check((await blockAt(target.x, target.y, target.z)) === 1, 'edits survive a page reload');

    // ---- reset -------------------------------------------------------------
    await page.keyboard.press('Escape');
    await waitState('paused');
    await page.click('#btn-reset');
    await page.click('#btn-reset');
    await page.waitForFunction(() => window.loamlight?.worldReady() === true || window.loamlight?.stats().pending === 0, null, {
      timeout: READY_TIMEOUT,
      polling: 250,
    });
    await settle(500);
    check((await blockAt(target.x, target.y, target.z)) === original, 'Reset world restores the original block');

    // ---- back to menu ------------------------------------------------------
    await page.click('#btn-quit');
    await waitState('menu');
    check(await page.isVisible('#btn-play'), 'Quit returns to the main menu');

    check(errors.length === 0, `no page errors (${errors.join('; ')})`);
    console.log(`Smoke test passed: ${passed} checks.`);
  } finally {
    await browser.close();
    await server.close();
    await rm(tempDir, { recursive: true, force: true });
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
