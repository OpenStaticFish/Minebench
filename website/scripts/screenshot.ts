/**
 * Visual review + real-browser audit for the LUMENVALE marketing site.
 *
 *   bun run screenshot        (builds first, then runs this script)
 *
 * Serves the production build with Vite preview on an ephemeral local port,
 * opens it in headless Chrome at desktop (1440 × 900) and mobile (390 × 844),
 * checks layout, images, navigation, lightbox and the playable-prototype link,
 * then writes review captures to website/screenshots/:
 *
 *   hero-desktop.png   full-desktop.png
 *   hero-mobile.png    full-mobile.png
 *
 * Override browser discovery with CHROME_PATH=/path/to/chrome.
 */
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { preview } from 'vite';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'screenshots');
const DESKTOP = { width: 1440, height: 900 };
const MOBILE = { width: 390, height: 844 };

interface CheckResult {
  name: string;
  ok: boolean;
  detail?: string;
}

const checks: CheckResult[] = [];

function check(name: string, ok: boolean, detail?: string): void {
  checks.push({ name, ok, detail });
  const suffix = detail ? ` — ${detail}` : '';
  console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${suffix}`);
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

async function scrollThrough(page: Page): Promise<void> {
  const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const step = await page.evaluate(() => Math.max(280, Math.round(window.innerHeight * 0.6)));
  for (let y = 0; y <= total; y += step) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: 'instant' as ScrollBehavior }), y);
    await page.waitForTimeout(110);
  }
  // Sweep any reveal target the scroll steps skipped past (slow frames can
  // coalesce IntersectionObserver updates) into the middle of the viewport.
  for (let attempt = 0; attempt < 40; attempt++) {
    const moved = await page.evaluate(() => {
      const el = document.querySelector<HTMLElement>('[data-reveal]:not(.is-visible)');
      if (!el) return false;
      el.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
      return true;
    });
    if (!moved) break;
    await page.waitForTimeout(160);
  }
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
  await page.waitForTimeout(450);
}

async function settle(page: Page): Promise<void> {
  await page.evaluate(async () => {
    await document.fonts.ready;
    // Wait for fonts and any image whose request has already started. Lazy
    // images further down the page are fetched later, while scrollThrough()
    // walks the page.
    const pending = Array.from(document.images)
      .filter((img) => !img.complete && img.loading !== 'lazy')
      .map(
        (img) =>
          new Promise<void>((resolveImage) => {
            img.addEventListener('load', () => resolveImage(), { once: true });
            img.addEventListener('error', () => resolveImage(), { once: true });
            window.setTimeout(resolveImage, 5000);
          }),
      );
    await Promise.all(pending);
  });
}

async function attachErrorLog(page: Page, errors: string[], label: string): Promise<void> {
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`[${label}] ${message.text()}`);
  });
  page.on('pageerror', (error) => errors.push(`[${label}] pageerror: ${error.message}`));
}

async function openLightbox(page: Page, trigger: string): Promise<void> {
  await page.evaluate((selector) => {
    document.querySelector(selector)?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior });
  }, trigger);
  await page.waitForTimeout(160);
  await page.locator(trigger).click();
  await page.waitForSelector('#lightbox[open]', { timeout: 5000 });
}

async function auditDesktop(page: Page, baseUrl: string, errors: string[]): Promise<void> {
  await settle(page);

  const structure = await page.evaluate(() => {
    const ids = ['valley', 'gallery', 'features', 'controls', 'tech', 'status', 'play'];
    return {
      headingCount: document.querySelectorAll('h1').length,
      missingSections: ids.filter((id) => !document.getElementById(id)),
      hasFooter: Boolean(document.querySelector('footer.site-footer')),
      hasNav: Boolean(document.querySelector('nav[aria-label="Primary"]')),
      brokenAnchors: Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'))
        .map((a) => a.hash.slice(1))
        .filter((id) => id.length > 0 && !document.getElementById(id)),
    };
  });
  check('one h1 and all seven content sections present', structure.headingCount === 1 && structure.missingSections.length === 0 && structure.hasFooter && structure.hasNav, JSON.stringify(structure.missingSections));
  check('all in-page anchors resolve', structure.brokenAnchors.length === 0, structure.brokenAnchors.join(', '));

  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    clientWidth: document.documentElement.clientWidth,
  }));
  check('desktop has no horizontal overflow', overflow.scrollWidth <= overflow.clientWidth + 1, `${overflow.scrollWidth} / ${overflow.clientWidth}`);

  await scrollThrough(page);
  const reveal = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('[data-reveal]'));
    const images = Array.from(document.images).map((img) => ({
      src: img.getAttribute('src'),
      ok: img.complete && img.naturalWidth === 1440 && img.naturalHeight === 900,
    }));
    return {
      total: all.length,
      hidden: all.filter((el) => !el.classList.contains('is-visible')).length,
      images,
    };
  });
  check('scroll reveals fire for every section', reveal.total > 20 && reveal.hidden === 0, `${reveal.total - reveal.hidden}/${reveal.total}`);
  check('all screenshot images decode at 1440 × 900', reveal.images.length === 4 && reveal.images.every((img) => img.ok), reveal.images.map((img) => img.src).join(', '));

  // Section spy: scrolling to Controls should mark its nav link as current.
  await page.evaluate(() => {
    const target = document.getElementById('controls');
    if (target) window.scrollTo({ top: target.offsetTop, behavior: 'instant' as ScrollBehavior });
  });
  await page.waitForTimeout(350);
  const current = await page.evaluate(() => document.querySelector('.nav-list a[href="#controls"]')?.getAttribute('aria-current'));
  check('navigation highlights the section in view', current === 'true', String(current));

  // Lightbox: open in-game capture, verify content, close with Escape + focus restore.
  await openLightbox(page, 'a.shot-frame[data-title^="In-game"]');
  const lightboxState = await page.evaluate(() => {
    const dialog = document.getElementById('lightbox') as HTMLDialogElement | null;
    const img = dialog?.querySelector<HTMLImageElement>('[data-lightbox-img]');
    return {
      open: Boolean(dialog?.open),
      title: document.getElementById('lightbox-title')?.textContent ?? '',
      caption: dialog?.querySelector('[data-lightbox-caption]')?.textContent ?? '',
      imgOk: Boolean(img && img.complete && img.naturalWidth === 1440),
      modalOpen: document.documentElement.classList.contains('modal-open'),
    };
  });
  check('lightbox opens with title, caption and full-size image', lightboxState.open && lightboxState.title.includes('In-game') && lightboxState.caption.length > 30 && lightboxState.imgOk && lightboxState.modalOpen, lightboxState.title);

  await page.keyboard.press('Escape');
  await page.waitForFunction(
    () =>
      !(document.querySelector('#lightbox') as HTMLDialogElement | null)?.open &&
      !document.documentElement.classList.contains('modal-open'),
    { timeout: 4000 },
  );
  // The dialog's close event restores focus on the next task.
  await page
    .waitForFunction(
      () => ((document.activeElement as HTMLElement | null)?.dataset.title ?? '').includes('In-game'),
      { timeout: 2000 },
    )
    .catch(() => undefined);
  const afterEscape = await page.evaluate(() => ({
    modalOpen: document.documentElement.classList.contains('modal-open'),
    focused: (document.activeElement as HTMLAnchorElement | null)?.dataset.title ?? '',
  }));
  check('Escape closes lightbox and restores focus to the trigger', !afterEscape.modalOpen && afterEscape.focused.includes('In-game'), afterEscape.focused);

  await openLightbox(page, 'a.shot-frame[data-title^="Main menu"]');
  const menuTitle = await page.textContent('#lightbox-title');
  const menuImgOk = await page.evaluate(() => {
    const img = document.querySelector<HTMLImageElement>('#lightbox [data-lightbox-img]');
    return Boolean(img && img.naturalWidth === 1440 && img.src.includes('main-menu.png'));
  });
  check('second screenshot loads in the lightbox', (menuTitle ?? '').includes('Main menu') && menuImgOk, menuTitle ?? '');
  await page.click('[data-lightbox-close]');
  await page.waitForFunction(() => !(document.getElementById('lightbox') as HTMLDialogElement | null)?.open, { timeout: 4000 });
  check('lightbox close button works', true);

  // Backdrop click should dismiss the dialog as well.
  await openLightbox(page, 'a.shot-frame[data-title^="In-game"]');
  await page.mouse.click(8, 8);
  await page.waitForFunction(() => !(document.getElementById('lightbox') as HTMLDialogElement | null)?.open, { timeout: 4000 }).catch(() => undefined);
  const closedByBackdrop = await page.evaluate(() => !(document.getElementById('lightbox') as HTMLDialogElement | null)?.open);
  check('backdrop click dismisses the lightbox', closedByBackdrop);
  if (!closedByBackdrop) await page.keyboard.press('Escape');
  // Let the dialog's async close event finish restoring focus before the
  // script scrolls back to the top for the captures.
  await page.waitForTimeout(180);

  // The primary CTA target is a real snapshot of the prototype: it must serve
  // and boot to its own title screen in this browser (software WebGL is fine).
  const gameUrl = new URL('./play/index.html', baseUrl).href;
  const gameResponse = await page.context().request.get(gameUrl);
  const gameText = await gameResponse.text();
  check('“Play the prototype” target serves the game snapshot', gameResponse.status() === 200 && gameText.includes('LUMENVALE'), `HTTP ${gameResponse.status()}`);

  const gamePage = await page.context().newPage();
  attachErrorLog(gamePage, errors, 'game-snapshot');
  try {
    await gamePage.goto(gameUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await gamePage.waitForSelector('body[data-ready="1"]', { timeout: 90_000 });
    const gameInfo = await gamePage.evaluate(() => {
      const api = (window as unknown as {
        __lumenvale?: { getState?: () => { state?: string; ready?: boolean; spawn?: { biome?: string } } };
      }).__lumenvale;
      const state = api?.getState?.();
      return { title: document.title, state: state?.state, ready: state?.ready, biome: state?.spawn?.biome };
    });
    check(
      'playable snapshot boots to its Frostpeak Highlands menu',
      gameInfo.title.includes('LUMENVALE') && gameInfo.state === 'menu' && gameInfo.ready === true && gameInfo.biome === 'highlands',
      `${gameInfo.title} · ${gameInfo.state} · ${gameInfo.biome}`,
    );
  } finally {
    await gamePage.close();
  }

  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  });
  await page.waitForTimeout(600);
  const readyForCapture = await page.evaluate(() => ({
    scrollY: window.scrollY,
    focused: document.activeElement?.tagName ?? '',
  }));
  check('desktop is scrolled to the top before capture', readyForCapture.scrollY === 0 && readyForCapture.focused === 'BODY', JSON.stringify(readyForCapture));
}

async function auditMobile(page: Page): Promise<void> {
  await settle(page);

  const initial = await page.evaluate(() => {
    const toggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]');
    const nav = document.getElementById('primary-nav');
    return {
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
      toggleVisible: Boolean(toggle && toggle.offsetParent !== null),
      navVisible: Boolean(nav && nav.offsetParent !== null),
      ariaExpanded: toggle?.getAttribute('aria-expanded') ?? '',
    };
  });
  check('mobile has no horizontal overflow', initial.scrollWidth <= initial.clientWidth + 1, `${initial.scrollWidth} / ${initial.clientWidth}`);
  check('mobile navigation starts collapsed behind its toggle', initial.toggleVisible && !initial.navVisible && initial.ariaExpanded === 'false');

  await page.click('[data-nav-toggle]');
  await page.waitForTimeout(200);
  const opened = await page.evaluate(() => {
    const toggle = document.querySelector<HTMLButtonElement>('[data-nav-toggle]');
    const nav = document.getElementById('primary-nav');
    return {
      expanded: toggle?.getAttribute('aria-expanded') ?? '',
      navVisible: Boolean(nav && nav.offsetParent !== null),
      links: nav ? nav.querySelectorAll('a').length : 0,
    };
  });
  check('menu toggle opens the mobile navigation', opened.expanded === 'true' && opened.navVisible && opened.links >= 7, `${opened.links} links`);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  const closed = await page.evaluate(() => ({
    expanded: document.querySelector('[data-nav-toggle]')?.getAttribute('aria-expanded') ?? '',
    focusOnToggle: document.activeElement === document.querySelector('[data-nav-toggle]'),
  }));
  check('Escape closes mobile navigation and returns focus to the toggle', closed.expanded === 'false' && closed.focusOnToggle);

  await page.click('[data-nav-toggle]');
  await page.waitForTimeout(150);
  await page.click('#primary-nav a[href="#features"]');
  await page.waitForTimeout(300);
  const afterLink = await page.evaluate(() => ({
    expanded: document.querySelector('[data-nav-toggle]')?.getAttribute('aria-expanded') ?? '',
    hash: window.location.hash,
    navVisible: Boolean(document.getElementById('primary-nav')?.offsetParent),
  }));
  check('choosing a mobile nav link closes the menu and jumps to the section', afterLink.expanded === 'false' && afterLink.hash === '#features' && !afterLink.navVisible, afterLink.hash);
  await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior }));
  await page.waitForTimeout(300);

  await scrollThrough(page);
  const reveal = await page.evaluate(() => {
    const all = Array.from(document.querySelectorAll('[data-reveal]'));
    return { total: all.length, hidden: all.filter((el) => !el.classList.contains('is-visible')).length };
  });
  check('mobile scroll reveals fire for every section', reveal.total > 20 && reveal.hidden === 0, `${reveal.total - reveal.hidden}/${reveal.total}`);

  // Lightbox works on a phone-sized viewport too.
  await openLightbox(page, 'a.shot-frame[data-title^="In-game"]');
  const mobileLightbox = await page.evaluate(() => {
    const dialog = document.getElementById('lightbox') as HTMLDialogElement | null;
    const img = dialog?.querySelector<HTMLImageElement>('[data-lightbox-img]');
    const rect = dialog?.getBoundingClientRect();
    return {
      open: Boolean(dialog?.open),
      imgOk: Boolean(img && img.naturalWidth === 1440),
      fits: Boolean(rect && rect.left >= 0 && rect.right <= window.innerWidth),
    };
  });
  check('mobile lightbox opens and fits the viewport', mobileLightbox.open && mobileLightbox.imgOk && mobileLightbox.fits);
  await page.click('[data-lightbox-close]');
  await page.waitForFunction(() => !(document.getElementById('lightbox') as HTMLDialogElement | null)?.open, { timeout: 4000 });
  // Focus returns to the gallery trigger when the dialog closes; wait for that
  // to finish, then blur and return to the top for the captures.
  await page.waitForTimeout(180);

  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
  });
  await page.waitForTimeout(500);
  const readyForCapture = await page.evaluate(() => ({
    scrollY: window.scrollY,
    focused: document.activeElement?.tagName ?? '',
  }));
  check('mobile is scrolled to the top before capture', readyForCapture.scrollY === 0 && readyForCapture.focused === 'BODY', JSON.stringify(readyForCapture));
}

async function main(): Promise<void> {
  if (!existsSync(join(ROOT, 'dist', 'index.html'))) {
    throw new Error('dist/index.html is missing. Run "bun run build" before the screenshot script.');
  }
  mkdirSync(OUT_DIR, { recursive: true });
  const executablePath = findBrowser();
  console.log(`Browser: ${executablePath}`);

  let server: Awaited<ReturnType<typeof preview>> | null = null;
  let browser: Browser | null = null;
  let desktopContext: BrowserContext | null = null;
  let mobileContext: BrowserContext | null = null;
  const errors: string[] = [];

  try {
    server = await preview({
      root: ROOT,
      logLevel: 'error',
      preview: { host: '127.0.0.1', port: 0, strictPort: false },
    });
    const baseUrl = server.resolvedUrls?.local[0];
    if (!baseUrl) throw new Error('Vite preview did not report a local URL.');
    console.log(`Preview server: ${baseUrl}`);

    browser = await chromium.launch({
      executablePath,
      headless: true,
      args: [
        '--no-sandbox',
        '--disable-dev-shm-usage',
        '--hide-scrollbars',
        '--force-color-profile=srgb',
        // Software WebGL so the bundled prototype snapshot can boot headlessly.
        '--ignore-gpu-blocklist',
        '--enable-webgl',
        '--use-gl=angle',
        '--use-angle=swiftshader',
        '--enable-unsafe-swiftshader',
      ],
    });

    // ── Desktop pass ──────────────────────────────────────────────────────
    desktopContext = await browser.newContext({
      viewport: DESKTOP,
      deviceScaleFactor: 1,
      colorScheme: 'dark',
    });
    const desktop = await desktopContext.newPage();
    await attachErrorLog(desktop, errors, 'desktop');
    await desktop.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await desktop.waitForSelector('main#main', { timeout: 15_000 });
    await auditDesktop(desktop, baseUrl, errors);

    await desktop.screenshot({ path: join(OUT_DIR, 'hero-desktop.png') });
    console.log('Saved screenshots/hero-desktop.png');
    await desktop.screenshot({ path: join(OUT_DIR, 'full-desktop.png'), fullPage: true });
    console.log('Saved screenshots/full-desktop.png');

    // ── Mobile pass ───────────────────────────────────────────────────────
    mobileContext = await browser.newContext({
      viewport: MOBILE,
      deviceScaleFactor: 1,
      colorScheme: 'dark',
    });
    const mobile = await mobileContext.newPage();
    await attachErrorLog(mobile, errors, 'mobile');
    await mobile.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await mobile.waitForSelector('main#main', { timeout: 15_000 });
    await auditMobile(mobile);

    await mobile.screenshot({ path: join(OUT_DIR, 'hero-mobile.png') });
    console.log('Saved screenshots/hero-mobile.png');
    await mobile.screenshot({ path: join(OUT_DIR, 'full-mobile.png'), fullPage: true });
    console.log('Saved screenshots/full-mobile.png');

    check('no browser console or page errors', errors.length === 0, errors.join(' | ') || 'clean');
  } finally {
    if (mobileContext) await mobileContext.close().catch(() => undefined);
    if (desktopContext) await desktopContext.close().catch(() => undefined);
    if (browser) await browser.close().catch(() => undefined);
    if (server) {
      const running = server;
      const httpServer = running.httpServer as typeof running.httpServer & { closeAllConnections?: () => void };
      httpServer.closeAllConnections?.();
      await new Promise<void>((resolveClose) => httpServer.close(() => resolveClose()));
    }
  }

  const failed = checks.filter((entry) => !entry.ok);
  const passes = checks.length - failed.length;
  console.log(`\n${passes}/${checks.length} browser checks passed.`);
  if (failed.length > 0) {
    throw new Error(`Site audit failed:\n${failed.map((entry) => `- ${entry.name}${entry.detail ? ` (${entry.detail})` : ''}`).join('\n')}`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
