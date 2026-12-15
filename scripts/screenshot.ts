/**
 * Captures the two deliverable screenshots from a real browser session.
 *
 *   bun run screenshot
 *
 * Starts a local Vite dev server in-process, launches an installed Chrome /
 * Chromium via playwright-core (headless, software WebGL when no GPU is
 * present), waits for the world to finish streaming, and writes:
 *
 *   screenshots/main-menu.png  — the live main menu over the rendered valley
 *   screenshots/in-game.png    — the playable HUD after entering the world
 *
 * Override browser discovery with CHROME_PATH=/path/to/chrome.
 */
import { mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from 'playwright-core';
import { createServer, type ViteDevServer } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'screenshots');
const VIEWPORT = { width: 1440, height: 900 };

interface DebugState {
  state: string;
  loading: boolean;
  ready: boolean;
  pointerLocked: boolean;
  stats: { renderedChunks: number; drawCalls: number; triangles: number };
}

function findBrowser(): string {
  const explicit = process.env.CHROME_PATH;
  if (explicit) {
    try {
      statSync(explicit);
      return explicit;
    } catch {
      throw new Error(`CHROME_PATH is set to "${explicit}" but no executable exists there.`);
    }
  }

  const candidates = [
    Bun.which('google-chrome'),
    Bun.which('google-chrome-stable'),
    Bun.which('chromium'),
    Bun.which('chromium-browser'),
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/snap/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  for (const candidate of candidates) {
    if (!candidate) continue;
    try {
      statSync(candidate);
      return candidate;
    } catch {
      // Try the next candidate.
    }
  }
  throw new Error(
    'No Chrome/Chromium binary found. Install one or run with CHROME_PATH=/path/to/chrome.',
  );
}

async function readDebug(page: Page): Promise<DebugState | null> {
  return page.evaluate(() => {
    const api = (window as unknown as { __lumenvale?: { getState(): DebugState } }).__lumenvale;
    return api ? api.getState() : null;
  });
}

async function main(): Promise<void> {
  mkdirSync(OUT_DIR, { recursive: true });
  const executablePath = findBrowser();
  console.log(`Browser: ${executablePath}`);

  let server: ViteDevServer | null = null;
  let browser: Browser | null = null;

  try {
    server = await createServer({
      root: ROOT,
      logLevel: 'error',
      server: { host: '127.0.0.1', port: 0, strictPort: false },
    });
    await server.listen();
    const address = server.httpServer?.address();
    const port = address && typeof address === 'object' ? address.port : 5173;
    const url = `http://127.0.0.1:${port}/`;
    console.log(`Dev server: ${url}`);

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--ignore-gpu-blocklist',
        '--enable-webgl',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
        '--hide-scrollbars',
        '--force-color-profile=srgb',
      ],
    });

    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      colorScheme: 'dark',
    });
    const page = await context.newPage();
    const consoleErrors: string[] = [];
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });
    page.on('pageerror', (error) => consoleErrors.push(`pageerror: ${error.message}`));

    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60_000 });

    // Main menu: wait until terrain streaming has finished and fonts are ready.
    await page.waitForSelector('body[data-ready="1"]', { timeout: 120_000 });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(1100);

    const menuState = await readDebug(page);
    console.log('Menu state:', JSON.stringify(menuState));
    const menuPath = join(OUT_DIR, 'main-menu.png');
    await page.screenshot({ path: menuPath });
    console.log(`Saved ${menuPath}`);

    // Enter the world.
    await page.click('#btn-play');
    await page.waitForSelector('body[data-state="playing"]', { timeout: 10_000 });
    await page.waitForSelector('body[data-state="playing"][data-ready="1"]', { timeout: 120_000 });
    await page.waitForTimeout(900);

    // The initial Enter World click already requested pointer lock inside a
    // real user gesture. Do not click the viewport here: with lock active a
    // click would break a block, and moving the cursor across the screen first
    // would legitimately turn the camera. The HUD hint handles any headless
    // environment that declines pointer lock.
    await page.waitForTimeout(400);
    const playState = await readDebug(page);
    console.log('In-game state:', JSON.stringify(playState));

    const playPath = join(OUT_DIR, 'in-game.png');
    await page.screenshot({ path: playPath });
    console.log(`Saved ${playPath}`);

    if (consoleErrors.length > 0) {
      console.error('Browser console errors:\n' + consoleErrors.join('\n'));
      throw new Error('Screenshot run finished with browser console errors.');
    }

    if (!playState || playState.state !== 'playing' || playState.stats.renderedChunks < 10) {
      throw new Error('In-game state did not look healthy after capture.');
    }
  } finally {
    if (browser) await browser.close().catch(() => undefined);
    if (server) await server.close().catch(() => undefined);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
