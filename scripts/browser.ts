/**
 * Shared helpers for the scripts that drive a headless browser: start (or
 * reuse) a server for the game or the site, launch Chromium through Playwright,
 * and run another package script as a child process.
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser } from 'playwright';
import { build, preview } from 'vite';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SITE_CONFIG = path.join(ROOT, 'site/vite.config.ts');

/**
 * Chromium flags for machines without a GPU. They allow the software
 * rasteriser to provide WebGL instead of failing to create a context; on a
 * machine with a GPU they change nothing.
 */
const LAUNCH_ARGS = ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];

export function launchBrowser(): Promise<Browser> {
  const executablePath = process.env.CHROME_PATH;
  return chromium.launch({ ...(executablePath ? { executablePath } : {}), args: LAUNCH_ARGS });
}

export interface Server {
  url: string;
  close(): Promise<void>;
}

export interface ServeOptions {
  /** Vite config to build and serve; defaults to the game's. */
  configFile?: string;
  /** Preview port; defaults to the game's (4173). */
  port?: number;
}

/**
 * Serve a production build. Uses `SHOTS_URL` when set (for example a dev
 * server that is already running); otherwise builds and previews.
 */
export async function serve(options: ServeOptions = {}): Promise<Server> {
  if (process.env.SHOTS_URL) return { url: process.env.SHOTS_URL, close: async () => {} };
  // With a config file, that config decides the project root (the site's
  // config points at site/); without one, the repository root is the game.
  const project = options.configFile ? { configFile: options.configFile } : { root: ROOT };
  await build({ ...project, logLevel: 'warn' });
  const server = await preview({
    ...project,
    logLevel: 'warn',
    preview: { port: options.port ?? 4173, strictPort: false },
  });
  const url = server.resolvedUrls?.local[0];
  if (!url) throw new Error('Preview server did not report a local URL');
  return {
    url,
    close: () => new Promise<void>((resolve, reject) => server.httpServer.close((e) => (e ? reject(e) : resolve()))),
  };
}

/** Run `bun run <script>` in the repository and wait for it to finish. */
export function runScript(script: string): void {
  const result = Bun.spawnSync([process.execPath, 'run', script], {
    cwd: ROOT,
    stdio: ['ignore', 'inherit', 'inherit'],
  });
  if (result.exitCode !== 0) throw new Error(`\`bun run ${script}\` failed with exit code ${result.exitCode}`);
}
