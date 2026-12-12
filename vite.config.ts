import { existsSync } from 'node:fs'
import { defineConfig } from 'vite'

export default defineConfig({
  build: { rolldownOptions: { input: ['index.html', 'play/index.html'] } },
  plugins: [{
    name: 'optional-game-captures',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        // Resolve optional files before Vite sees asset URLs. Keep missing slots
        // in the layout, including when the website is built before the game.
        return html.replace(/<img data-shot="([\w-]+)"([^>]*)>/g, (_, name, attributes) => {
          const png = `screenshots/${name}.png`
          const webp = `site/optimized/${name}.webp`
          if (!existsSync(png))
            return `<span class="missing">Screenshot unavailable: ${name}.png</span>`
          return `<img src="/${existsSync(webp) ? webp : png}"${attributes}>`
        })
      },
    },
  }],
})
