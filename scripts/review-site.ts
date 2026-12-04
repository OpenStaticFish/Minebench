/**
 * Visual review of the landing page.
 *
 *   bun run site:review
 *
 * Builds the site the same way `bun run site:build` does, serves it, saves
 * full-page screenshots at desktop and phone sizes into `site/review/`, and
 * runs a small audit of the rendered page: structure, accessible names, alt
 * text, text sizes, colour contrast, overflow, and whether the game
 * screenshots loaded.
 *
 * The audit is a sanity check, not a replacement for testing with real
 * assistive technology.
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { preview } from 'vite';
import { ROOT, SITE_CONFIG, launchBrowser, runScript } from './browser';

const OUT_DIR = path.join(ROOT, 'site/review');
const VIEWPORTS = [
  { name: 'desktop', width: 1440, height: 900, deviceScaleFactor: 1 },
  { name: 'mobile', width: 390, height: 844, deviceScaleFactor: 2 },
] as const;

interface Check {
  name: string;
  ok: boolean;
  detail: string;
}

/** Runs inside the page. Keep it self-contained: it is serialised and evaluated there. */
function auditPage(): Check[] {
  const checks: Check[] = [];
  const add = (name: string, ok: boolean, detail = ''): void => {
    checks.push({ name, ok, detail });
  };
  // getClientRects() is empty for anything inside a display:none subtree, which
  // computed styles alone do not reveal for descendants.
  const visible = (el: Element): boolean => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const text = (el: Element): string => (el.textContent ?? '').replace(/\s+/g, ' ').trim();
  const hasOwnText = (el: Element): boolean =>
    [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '');

  // Structure
  const headings = [...document.querySelectorAll('h1, h2, h3, h4, h5, h6')].filter(visible);
  add('exactly one h1', document.querySelectorAll('h1').length === 1, `${document.querySelectorAll('h1').length} found`);
  let skipped = '';
  for (let i = 1; i < headings.length; i++) {
    const previous = Number(headings[i - 1].tagName[1]);
    const current = Number(headings[i].tagName[1]);
    if (current > previous + 1) skipped = `h${previous} then h${current}`;
  }
  add('headings never skip a level', skipped === '', skipped);
  add(
    'header, nav, main and footer are present',
    ['header', 'nav', 'main', 'footer'].every((tag) => document.querySelector(tag) !== null),
  );
  const skipLink = document.querySelector<HTMLAnchorElement>('.skip-link');
  add(
    'skip link points at the main content',
    skipLink !== null && document.querySelector(skipLink.getAttribute('href') ?? '') !== null,
  );
  add('page language is set', document.documentElement.lang !== '');
  const description = document.querySelector('meta[name="description"]')?.getAttribute('content') ?? '';
  add('title and meta description are set', document.title.length > 10 && description.length > 40);

  // Names and alternatives
  const images = [...document.querySelectorAll('img')].filter((img) => visible(img) && !img.closest('dialog'));
  const terse = images.filter((img) => (img.getAttribute('alt') ?? '').trim().length < 10);
  add('every image has descriptive alt text', terse.length === 0, `${terse.length} of ${images.length} without`);
  const controls = [...document.querySelectorAll('a[href], button')].filter(visible);
  const unnamed = controls.filter(
    (el) => text(el) === '' && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby'),
  );
  add('every link and button has an accessible name', unnamed.length === 0, `${unnamed.length} of ${controls.length} without`);

  // Layout
  const root = document.documentElement;
  add('no horizontal overflow', root.scrollWidth <= root.clientWidth, `${root.scrollWidth}px wide in a ${root.clientWidth}px viewport`);

  let smallest = Infinity;
  for (const el of document.querySelectorAll('body *')) {
    if (visible(el) && hasOwnText(el)) smallest = Math.min(smallest, parseFloat(getComputedStyle(el).fontSize));
  }
  add('no text smaller than 14px', smallest >= 14, `smallest is ${smallest}px`);

  // Contrast of text against the nearest opaque background behind it.
  const parse = (value: string): number[] | null => {
    const match = value.match(/rgba?\(([^)]+)\)/);
    if (!match) return null;
    const parts = match[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  };
  const luminance = ([r, g, b]: number[]): number => {
    const channel = (c: number): number => {
      const s = c / 255;
      return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  };
  const backgroundOf = (el: Element): number[] => {
    for (let node: Element | null = el; node; node = node.parentElement) {
      const colour = parse(getComputedStyle(node).backgroundColor);
      if (colour && colour[3] > 0) return colour;
    }
    return [11, 16, 32];
  };
  let worst = { ratio: Infinity, detail: '' };
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || !hasOwnText(el)) continue;
    const style = getComputedStyle(el);
    const foreground = parse(style.color);
    if (!foreground) continue;
    const a = luminance(foreground);
    const b = luminance(backgroundOf(el));
    const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const size = parseFloat(style.fontSize);
    const large = size >= 24 || (parseInt(style.fontWeight, 10) >= 700 && size >= 18.66);
    const required = large ? 3 : 4.5;
    if (ratio < required && ratio < worst.ratio) {
      worst = { ratio, detail: `"${text(el).slice(0, 40)}" is ${ratio.toFixed(2)}:1, needs ${required}:1` };
    }
  }
  add('text contrast meets WCAG AA', worst.ratio === Infinity, worst.detail);

  // Content
  const shots = [...document.querySelectorAll<HTMLImageElement>('.shot-image')];
  const broken = shots.filter((img) => !img.complete || img.naturalWidth === 0).length;
  add('game screenshots loaded', broken === 0, `${broken} of ${shots.length} missing`);
  const figures = document.querySelectorAll('.shot.is-missing').length;
  add('no screenshot placeholders are showing', figures === 0, `${figures} placeholder(s)`);

  return checks;
}

async function main(): Promise<void> {
  runScript('site:build');
  await mkdir(OUT_DIR, { recursive: true });

  const browser = await launchBrowser();
  const failures: string[] = [];
  try {
    // The site's config supplies the project root; passing one here would override it.
    const server = await preview({ configFile: SITE_CONFIG, logLevel: 'warn', preview: { port: 4174, strictPort: false } });
    const url = server.resolvedUrls?.local[0];
    if (!url) throw new Error('Preview server did not report a local URL');
    try {
      for (const viewport of VIEWPORTS) {
        const context = await browser.newContext({
          viewport: { width: viewport.width, height: viewport.height },
          deviceScaleFactor: viewport.deviceScaleFactor,
          isMobile: viewport.name === 'mobile',
          hasTouch: viewport.name === 'mobile',
        });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (error) => errors.push(error.message));
        page.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text());
        });
        await page.goto(url);
        await page.waitForLoadState('networkidle');
        // Load and decode every image (including the lazily loaded ones) so
        // the full-page screenshot cannot catch an empty frame.
        await page.evaluate(async () => {
          for (const image of document.images) image.loading = 'eager';
          await Promise.all([...document.images].map((image) => image.decode().catch(() => undefined)));
        });

        const file = path.join(OUT_DIR, `landing-${viewport.name}.png`);
        await page.screenshot({ path: file, fullPage: true });
        console.log(`\n${viewport.name} (${viewport.width}x${viewport.height}): ${path.relative(ROOT, file)}`);

        for (const check of await page.evaluate(auditPage)) {
          const detail = check.detail && !check.ok ? ` (${check.detail})` : '';
          console.log(`  ${check.ok ? 'ok  ' : 'FAIL'} ${check.name}${detail}`);
          if (!check.ok) failures.push(`${viewport.name}: ${check.name}${detail}`);
        }
        if (errors.length > 0) {
          for (const error of errors) console.log(`  FAIL console error: ${error}`);
          failures.push(`${viewport.name}: console errors`);
        }

        // The one piece of interactivity: the full-size viewer opens and closes.
        const zoom = page.locator('.shot-zoom').first();
        if (await zoom.isVisible()) {
          await zoom.click();
          const opened = await page.evaluate(() => {
            const dialog = document.querySelector<HTMLDialogElement>('#lightbox');
            const image = document.querySelector<HTMLImageElement>('#lightbox-image');
            return dialog?.open === true && (image?.getAttribute('src') ?? '').endsWith('-1600.webp') && image?.alt !== '';
          });
          await page.keyboard.press('Escape');
          const closed = await page.evaluate(() => document.querySelector<HTMLDialogElement>('#lightbox')?.open === false);
          console.log(`  ${opened && closed ? 'ok  ' : 'FAIL'} the full-size viewer opens and closes with Escape`);
          if (!opened || !closed) failures.push(`${viewport.name}: the full-size viewer did not open and close`);
        }

        // The call to action must lead somewhere real.
        const playHref = await page.getAttribute('a.btn-primary', 'href');
        const playUrl = playHref ? new URL(playHref, url) : null;
        const playStatus = playUrl ? (await fetch(playUrl)).status : 0;
        console.log(`  ${playStatus === 200 ? 'ok  ' : 'FAIL'} the Play button leads to the game (${playUrl?.href ?? 'no link'})`);
        if (playStatus !== 200) failures.push(`${viewport.name}: the Play button returned HTTP ${playStatus}`);

        // The page must also calm down when the visitor asks for less motion.
        const calm = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        const calmPage = await calm.newPage();
        await calmPage.goto(url);
        const motion = await calmPage.evaluate(() => ({
          scroll: getComputedStyle(document.documentElement).scrollBehavior,
          cloud: getComputedStyle(document.querySelector('.cloud') ?? document.body).animationDuration,
        }));
        const reduced = motion.scroll === 'auto' && parseFloat(motion.cloud) <= 0.001;
        console.log(`  ${reduced ? 'ok  ' : 'FAIL'} reduced motion is respected`);
        if (!reduced) failures.push(`${viewport.name}: reduced motion is not respected`);
        await calm.close();
        await context.close();
      }
    } finally {
      await new Promise<void>((resolve, reject) => server.httpServer.close((e) => (e ? reject(e) : resolve())));
    }
  } finally {
    await browser.close();
  }

  if (failures.length > 0) {
    console.error(`\n${failures.length} check(s) failed:`);
    for (const failure of failures) console.error(`  ${failure}`);
    process.exitCode = 1;
  } else {
    console.log('\nAll checks passed.');
  }
}

await main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
