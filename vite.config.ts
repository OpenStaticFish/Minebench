import { defineConfig } from 'vite';

// Relative base so the production build can be dropped into any static folder
// (or embedded from the marketing site) without rewriting asset URLs.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 1000,
  },
});
