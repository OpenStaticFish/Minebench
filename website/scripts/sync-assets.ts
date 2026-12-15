/**
 * Keeps the website's static assets in step with the prototype at the repo root.
 *
 *   bun run sync-assets
 *
 * - copies screenshots/{main-menu,in-game}.png  -> public/screenshots/
 * - copies dist/ (production game build)        -> public/play/
 *
 * Missing sources are skipped with a message instead of failing, so the site
 * still builds when it is copied out of the monorepo on its own (the synced
 * copies under public/ are kept in the project).
 */
import { cpSync, existsSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SITE_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const REPO_ROOT = resolve(SITE_ROOT, '..');
const PUBLIC_DIR = join(SITE_ROOT, 'public');

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} kB`;
}

function directorySize(path: string): number {
  // Small recursive size helper so the log stays honest without extra deps.
  let total = 0;
  for (const entry of new Bun.Glob('**/*').scanSync({ cwd: path })) {
    try {
      total += statSync(join(path, entry)).size;
    } catch {
      // Ignore entries that vanish mid-scan.
    }
  }
  return total;
}

function syncScreenshots(): void {
  const sourceDir = join(REPO_ROOT, 'screenshots');
  const targetDir = join(PUBLIC_DIR, 'screenshots');
  mkdirSync(targetDir, { recursive: true });

  for (const name of ['main-menu.png', 'in-game.png']) {
    const from = join(sourceDir, name);
    const to = join(targetDir, name);
    if (existsSync(from)) {
      cpSync(from, to);
      console.log(`screenshots/${name}  <-  ${from}  (${formatSize(statSync(to).size)})`);
    } else {
      console.log(
        existsSync(to)
          ? `screenshots/${name}  --  source missing, keeping existing copy`
          : `screenshots/${name}  --  MISSING at ${from}; add the real capture before building`,
      );
    }
  }
}

function syncGameSnapshot(): void {
  const sourceDir = join(REPO_ROOT, 'dist');
  const targetDir = join(PUBLIC_DIR, 'play');
  const builtIndex = join(sourceDir, 'index.html');

  if (existsSync(builtIndex)) {
    rmSync(targetDir, { recursive: true, force: true });
    cpSync(sourceDir, targetDir, { recursive: true });
    console.log(
      `play/  <-  ${sourceDir}  (${formatSize(directorySize(targetDir))}; static snapshot of the built prototype)`,
    );
    return;
  }

  if (existsSync(join(targetDir, 'index.html'))) {
    console.log('play/  --  root dist/ not found, keeping existing snapshot in public/play');
  } else {
    console.log(
      'play/  --  no built prototype found. Run "bun run build" in the repo root, then re-run sync-assets.',
    );
  }
}

syncScreenshots();
syncGameSnapshot();
