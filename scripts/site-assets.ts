/**
 * Prepares the static files the site serves from `site/public`:
 *
 *   fonts/pixelify-sans-latin.woff2   the display font, copied out of node_modules
 *   screenshots/<name>-<width>.webp   responsive variants of screenshots/<name>.png
 *   og-image.jpg                      a 1200x630 link preview made from the in-game shot
 *
 * `bun run site:dev` and `bun run site:build` run this first, so the site always
 * shows the screenshots that are currently in the repository.
 *
 * Image work uses WebAssembly codecs (jsquash) rather than a native addon such
 * as sharp: they behave the same on every platform Bun runs on, and the whole
 * job takes about a second. A screenshot that is missing is reported and
 * skipped; the build still succeeds and the page shows a labelled placeholder.
 */
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encode as encodeJpeg } from '@jsquash/jpeg';
import { decode as decodePng } from '@jsquash/png';
import resize from '@jsquash/resize';
import { encode as encodeWebp } from '@jsquash/webp';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'site/public');
const FONT_SOURCE = path.join(
  ROOT,
  'node_modules/@fontsource-variable/pixelify-sans/files/pixelify-sans-latin-wght-normal.woff2',
);

/** The screenshots the page shows, and the widths its `srcset` attributes list. */
const SCREENSHOTS = ['in-game', 'main-menu'] as const;
const WIDTHS = [640, 960, 1280, 1600];
const WEBP_QUALITY = 82;
/** Size of the link preview image (Open Graph). */
const OG_SIZE = { width: 1200, height: 630 } as const;

const toArrayBuffer = (bytes: Uint8Array): ArrayBuffer =>
  bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;

const kib = (file: string): string => `${(statSync(file).size / 1024).toFixed(0)} kB`;

/** Keep the centre of an image, cut to `width` x `height`. */
function centreCrop(image: ImageData, width: number, height: number): ImageData {
  const left = Math.floor((image.width - width) / 2);
  const top = Math.floor((image.height - height) / 2);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((top + row) * image.width + left) * 4;
    data.set(image.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { data, width, height, colorSpace: 'srgb' };
}

async function prepareScreenshot(name: string): Promise<number> {
  const source = path.join(ROOT, 'screenshots', `${name}.png`);
  if (!existsSync(source)) {
    console.warn(`  screenshots/${name}.png not found: the page will show a placeholder for it`);
    return 0;
  }
  const image = await decodePng(toArrayBuffer(await readFile(source)));
  const outDir = path.join(PUBLIC, 'screenshots');

  for (const width of WIDTHS) {
    const scaled = await resize(image, {
      width,
      height: Math.round((image.height * width) / image.width),
      method: 'lanczos3',
      fitMethod: 'stretch',
    });
    const file = path.join(outDir, `${name}-${width}.webp`);
    writeFileSync(file, new Uint8Array(await encodeWebp(scaled, { quality: WEBP_QUALITY, method: 4 })));
    console.log(`  ${path.relative(ROOT, file)} (${kib(file)})`);
  }

  if (name === 'in-game') {
    // Fill the 1200x630 frame, then cut it to size from the middle.
    const scale = Math.max(OG_SIZE.width / image.width, OG_SIZE.height / image.height);
    const fitted = await resize(image, {
      width: Math.ceil(image.width * scale),
      height: Math.ceil(image.height * scale),
      method: 'lanczos3',
      fitMethod: 'stretch',
    });
    const cropped = centreCrop(fitted, OG_SIZE.width, OG_SIZE.height);
    const file = path.join(PUBLIC, 'og-image.jpg');
    writeFileSync(file, new Uint8Array(await encodeJpeg(cropped, { quality: 84 })));
    console.log(`  ${path.relative(ROOT, file)} (${kib(file)})`);
  }
  return WIDTHS.length + 1;
}

function prepareFont(): void {
  const outDir = path.join(PUBLIC, 'fonts');
  mkdirSync(outDir, { recursive: true });
  const file = path.join(outDir, 'pixelify-sans-latin.woff2');
  cpSync(FONT_SOURCE, file);
  console.log(`  ${path.relative(ROOT, file)} (${kib(file)})`);
}

async function main(): Promise<void> {
  const started = performance.now();
  // Start from an empty folder so variants of renamed or deleted screenshots
  // never linger.
  rmSync(path.join(PUBLIC, 'screenshots'), { recursive: true, force: true });
  mkdirSync(path.join(PUBLIC, 'screenshots'), { recursive: true });
  console.log('Preparing site assets');
  prepareFont();
  let written = 0;
  for (const name of SCREENSHOTS) written += await prepareScreenshot(name);
  const total = readdirSync(PUBLIC, { recursive: true }).length;
  console.log(`  ${written} image files in ${(performance.now() - started).toFixed(0)} ms (${total} files under site/public)`);
}

await main();
