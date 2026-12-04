/**
 * Capture the two benchmark screenshots from the real, running game:
 *
 *   screenshots/main-menu.png   the title screen over the live world backdrop
 *   screenshots/in-game.png     generated terrain with the HUD, in play
 *
 * Usage:
 *   bun run shots                                 build, serve the build, capture
 *   SHOTS_URL=http://localhost:5173 bun run shots  capture from a running server
 *
 * Environment:
 *   SHOTS_SEED     world seed (default "loamlight")
 *   SHOTS_DIR      output folder (default "<repo>/screenshots")
 *   SHOTS_VERBOSE  print browser console warnings
 *   CHROME_PATH    Chrome/Chromium binary, if Playwright's own is not installed
 *
 * The script drives headless Chromium through Playwright and saves what the
 * page actually renders; nothing is composited or drawn by the script.
 */
import { mkdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { GameStats } from '../src/game/debug';
import { ROOT, launchBrowser, serve } from './browser';

const OUT_DIR = path.resolve(process.env.SHOTS_DIR ?? path.join(ROOT, 'screenshots'));
const SEED = process.env.SHOTS_SEED ?? 'loamlight';
const VIEWPORT = { width: 1600, height: 900 };
const READY_TIMEOUT = 180_000;
/** Time for clouds and water to animate into a natural-looking frame. */
const SETTLE_MS = 1500;

async function report(file: string): Promise<void> {
  const { size } = await stat(file);
  console.log(`  wrote ${path.relative(ROOT, file)} (${(size / 1024).toFixed(0)} kB)`);
}

async function main(): Promise<void> {
  await mkdir(OUT_DIR, { recursive: true });
  const server = await serve();
  const browser = await launchBrowser();
  const problems: string[] = [];
  try {
    const page = await browser.newPage({ viewport: VIEWPORT, deviceScaleFactor: 1 });
    page.on('pageerror', (error) => problems.push(`page error: ${error.message}`));
    page.on('console', (message) => {
      // Warnings are printed but do not fail the run: headless software GL
      // emits driver performance notices for every screenshot read-back.
      if (message.type() === 'error') problems.push(`console error: ${message.text()}`);
      else if (message.type() === 'warning' && process.env.SHOTS_VERBOSE) console.log(`  console warning: ${message.text()}`);
    });

    console.log(`Capturing seed "${SEED}" at ${VIEWPORT.width}x${VIEWPORT.height} from ${server.url}`);

    // 1. Main menu: wait until the whole view radius behind the menu is meshed.
    await page.goto(`${server.url}?seed=${encodeURIComponent(SEED)}`);
    await page.waitForFunction(() => window.loamlight?.menuReady() === true, null, { timeout: READY_TIMEOUT, polling: 250 });
    await page.waitForTimeout(SETTLE_MS);
    const menuFile = path.join(OUT_DIR, 'main-menu.png');
    await page.screenshot({ path: menuFile });
    await report(menuFile);

    // 2. In game: autostart skips the click and the pointer lock; everything
    //    else (world generation, player, HUD) is the normal game.
    await page.goto(`${server.url}?seed=${encodeURIComponent(SEED)}&autostart=1`);
    await page.waitForFunction(() => window.loamlight?.worldReady() === true, null, { timeout: READY_TIMEOUT, polling: 250 });
    await page.waitForTimeout(SETTLE_MS);
    const gameFile = path.join(OUT_DIR, 'in-game.png');
    await page.screenshot({ path: gameFile });
    await report(gameFile);

    const stats: GameStats | undefined = await page.evaluate(() => window.loamlight?.stats());
    if (stats) console.log(`  in-game stats: ${JSON.stringify(stats)}`);
  } finally {
    await browser.close();
    await server.close();
  }

  if (problems.length > 0) {
    console.error('The page reported problems while capturing:');
    for (const problem of problems) console.error(`  ${problem}`);
    process.exitCode = 1;
  }
}

await main();
