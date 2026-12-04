/**
 * Vite configuration for the marketing site (the game uses the config in the
 * repository root). The site is a separate small app so the two can be built
 * and deployed independently, while sharing the repository's tooling.
 */
import { cpSync, existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const siteRoot = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(siteRoot, '..');

/**
 * Points the "Play" links at the game. While developing, that is the game's dev
 * server; in a build it is the copy of the game placed next to the page.
 * Set VITE_GAME_URL to override both (for example a separate deployment).
 */
function gameLinks(): Plugin {
  return {
    name: 'loamlight-game-links',
    transformIndexHtml: {
      order: 'pre',
      handler(html, context) {
        const url = process.env.VITE_GAME_URL ?? (context.server ? 'http://localhost:5173/' : 'play/');
        return html.replaceAll('href="play/"', `href="${url}"`);
      },
    },
  };
}

/**
 * Copies the game's production build into `dist/play/`, so that deploying the
 * site's output folder is enough to make the Play buttons work.
 */
function bundleGame(): Plugin {
  return {
    name: 'loamlight-bundle-game',
    apply: 'build',
    closeBundle() {
      const game = path.join(repoRoot, 'dist');
      if (!existsSync(game)) {
        this.warn('dist/ not found. Run `bun run build` first, or the Play links will lead to a 404.');
        return;
      }
      cpSync(game, path.join(siteRoot, 'dist/play'), { recursive: true });
    },
  };
}

export default defineConfig({
  root: siteRoot,
  // Vite would otherwise put its dependency cache in the repository's shared
  // node_modules/.vite, where it would overwrite the one the game's dev server
  // uses (and the other way round) whenever both run at the same time.
  cacheDir: path.join(siteRoot, '.vite'),
  // Relative asset URLs: the built site works from any folder or sub-path.
  base: './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
  },
  // The game already uses Vite's default ports.
  server: { port: 5174 },
  preview: { port: 4174 },
  plugins: [gameLinks(), bundleGame()],
});
