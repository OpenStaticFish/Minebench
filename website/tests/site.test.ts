import { describe, expect, test } from 'bun:test';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const html = readFileSync(join(SITE_ROOT, 'index.html'), 'utf8');
const lowerHtml = html.toLowerCase();
const css = ['base.css', 'sections.css', 'responsive.css']
  .map((file) => readFileSync(join(SITE_ROOT, 'src/styles', file), 'utf8'))
  .join('\n');
const pkg = JSON.parse(readFileSync(join(SITE_ROOT, 'package.json'), 'utf8')) as {
  scripts: Record<string, string>;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
};

function idsInHtml(): string[] {
  return Array.from(html.matchAll(/\bid="([^"]+)"/g), (match) => match[1] ?? '');
}

function attrs(tag: string, name: string): string | undefined {
  return tag.match(new RegExp(`\\b${name}="([^"]*)"`, 'i'))?.[1];
}

describe('site structure', () => {
  test('contains every required landmark and section', () => {
    expect(html).toContain('<header');
    expect(html).toContain('<main id="main"');
    expect(html).toContain('<footer');
    expect((html.match(/<h1\b/g) ?? []).length).toBe(1);

    for (const id of ['top', 'valley', 'gallery', 'features', 'controls', 'tech', 'status', 'play']) {
      expect(idsInHtml()).toContain(id);
    }

    // Each major section is labelled by its own heading.
    for (const label of ['valley-title', 'gallery-title', 'features-title', 'controls-title', 'tech-title', 'status-title', 'cta-title']) {
      expect(html).toContain(`aria-labelledby="${label}"`);
      expect(idsInHtml()).toContain(label);
    }
  });

  test('ids are unique', () => {
    const seen = new Set<string>();
    for (const id of idsInHtml()) {
      expect(seen.has(id)).toBe(false);
      seen.add(id);
    }
  });

  test('all in-page anchor links resolve to an existing id', () => {
    const ids = new Set(idsInHtml());
    const targets = Array.from(html.matchAll(/href="#([^"]+)"/g), (match) => match[1] ?? '');
    expect(targets.length).toBeGreaterThan(10);
    for (const target of targets) expect(ids.has(target)).toBe(true);
  });

  test('links opening a new tab use rel="noopener"', () => {
    const blankLinks = Array.from(html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/gs), (match) => match[0]);
    expect(blankLinks.length).toBeGreaterThanOrEqual(4);
    for (const tag of blankLinks) {
      expect(attrs(tag, 'rel')).toContain('noopener');
    }
  });

  test('navigation toggle is wired for progressive enhancement', () => {
    expect(html).toContain('data-nav-toggle');
    expect(html).toContain('aria-controls="primary-nav"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).toContain("classList.add('js')");
  });
});

describe('screenshots and images', () => {
  test('real screenshots are present and referenced', () => {
    for (const name of ['in-game.png', 'main-menu.png']) {
      expect(html).toContain(`./screenshots/${name}`);
      const path = join(SITE_ROOT, 'public/screenshots', name);
      expect(existsSync(path)).toBe(true);
      // PNG signature + IHDR dimensions (1440 x 900).
      const bytes = readFileSync(path);
      expect(bytes.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
      expect(bytes.readUInt32BE(16)).toBe(1440);
      expect(bytes.readUInt32BE(20)).toBe(900);
      expect(statSync(path).size).toBeGreaterThan(200_000);
    }
  });

  test('synced screenshot copies match the prototype captures at the repo root', () => {
    for (const name of ['in-game.png', 'main-menu.png']) {
      const rootCopy = join(SITE_ROOT, '..', 'screenshots', name);
      if (!existsSync(rootCopy)) continue;
      const synced = readFileSync(join(SITE_ROOT, 'public/screenshots', name));
      const source = readFileSync(rootCopy);
      expect(synced.equals(source)).toBe(true);
    }
  });

  test('every image has alt text, and content images are described', () => {
    const images = Array.from(html.matchAll(/<img\b[^>]*>/gs), (match) => match[0]);
    expect(images.length).toBe(4); // hero, featured shot, menu shot, lightbox placeholder
    let described = 0;
    for (const tag of images) {
      expect(tag).toContain('alt=');
      expect(attrs(tag, 'width')).toBe('1440');
      expect(attrs(tag, 'height')).toBe('900');
      const alt = attrs(tag, 'alt') ?? '';
      if (alt.length > 0) {
        described++;
        expect(alt.length).toBeGreaterThan(40);
      }
    }
    expect(described).toBe(3);
  });

  test('the in-game screenshot is the primary visual', () => {
    // First image in the document is the hero in-game capture.
    const firstImage = html.match(/<img\b[^>]*>/s)?.[0] ?? '';
    expect(firstImage).toContain('./screenshots/in-game.png');
    expect(firstImage).toContain('fetchpriority="high"');
  });

  test('below-the-fold screenshots are lazy loaded', () => {
    const lazy = Array.from(html.matchAll(/<img\b[^>]*loading="lazy"[^>]*>/gs));
    expect(lazy.length).toBe(2);
  });
});

describe('content coverage', () => {
  test('required game features and controls are described in the copy', () => {
    const needles = [
      'procedural', 'chunk', 'view distance', 'creative flight', 'gravity', 'block breaking',
      'clouds', 'caves', 'biomes', 'trees', 'beaches', 'mountains', 'water', 'screenshots',
      'double-tap space', 'shift', 'lmb', 'rmb', 'esc', 'sensitivity', 'field of view',
      'prototype', 'not a finished commercial game', 'under the hood', 'working today', 'not yet',
      'next up', 'capture notes',
    ];
    for (const needle of needles) expect(lowerHtml).toContain(needle);
  });

  test('no placeholder filler or lorem ipsum', () => {
    expect(lowerHtml).not.toContain('lorem ipsum');
    expect(lowerHtml).not.toContain('placeholder');
    expect(lowerHtml).not.toContain('coming soon');
    expect(lowerHtml).not.toContain('todo');
  });

  test('no external runtime requests are referenced', () => {
    expect(html).not.toMatch(/(?:src|href)="https?:\/\//);
    expect(css).not.toMatch(/url\(\s*['"]?https?:\/\//);
    expect(html).not.toMatch(/@import/);
  });
});

describe('prototype link', () => {
  test('primary calls to action point at the bundled playable snapshot', () => {
    const playLinks = Array.from(html.matchAll(/<a\b[^>]*href="\.\/play\/index\.html"[^>]*>/gs), (match) => match[0]);
    expect(playLinks.length).toBeGreaterThanOrEqual(3);
    // Use the explicit index.html path so the link also works in Vite's dev
    // server, which would otherwise SPA-fallback "/play/" to this page.
    expect(html).not.toContain('href="./play/"');
    expect(existsSync(join(SITE_ROOT, 'public/play/index.html'))).toBe(true);
    const gameHtml = readFileSync(join(SITE_ROOT, 'public/play/index.html'), 'utf8');
    expect(gameHtml).toContain('LUMENVALE');
    expect(existsSync(join(SITE_ROOT, 'public/play/favicon.svg'))).toBe(true);
  });
});

describe('styles and tooling', () => {
  test('responsive, focus and reduced-motion styles exist', () => {
    expect(css).toContain(':focus-visible');
    expect(css).toContain('prefers-reduced-motion: reduce');
    expect(css).toContain('@media (max-width: 1040px)');
    expect(css).toContain('@media (max-width: 980px)');
    expect(css).toContain('@media (max-width: 680px)');
    expect(css).toContain('@media (max-width: 560px)');
    expect(css).toContain('.skip-link');
  });

  test('locally bundled fonts referenced by @font-face exist', () => {
    const urls = Array.from(css.matchAll(/url\('([^']+)'\)/g), (match) => match[1] ?? '');
    expect(urls.length).toBe(3);
    for (const url of urls) {
      expect(url.startsWith('http')).toBe(false);
      const fontPath = resolve(SITE_ROOT, 'src/styles', url);
      expect(existsSync(fontPath)).toBe(true);
      expect(statSync(fontPath).size).toBeGreaterThan(10_000);
    }
  });

  test('package scripts cover install-time workflows', () => {
    for (const script of ['dev', 'build', 'preview', 'typecheck', 'test', 'check', 'screenshot', 'sync-assets']) {
      expect(typeof pkg.scripts[script]).toBe('string');
    }
    expect(pkg.scripts.build).toContain('vite build');
    expect(pkg.scripts.preview).toContain('vite preview');
    expect(pkg.scripts.test).toBe('bun test');
  });

  test('no runtime dependencies are shipped', () => {
    expect(pkg.dependencies).toBeUndefined();
    expect(Object.keys(pkg.devDependencies ?? {}).sort()).toEqual([
      '@types/bun', 'playwright-core', 'typescript', 'vite',
    ]);
  });
});
