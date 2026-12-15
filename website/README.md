# LUMENVALE — marketing website

The marketing and information website for **LUMENVALE**, the browser voxel sandbox prototype built in the first benchmark. It is a single, static, content-led landing page that uses the real game captures (`screenshots/in-game.png` and `screenshots/main-menu.png`) and lets visitors launch a synced build of the playable prototype.

![Desktop hero](screenshots/hero-desktop.png)

A live preview of the full page is saved at [screenshots/full-desktop.png](screenshots/full-desktop.png) (1440 × 10,595) and [screenshots/full-mobile.png](screenshots/full-mobile.png) (390 × 18,271); mobile hero at [screenshots/hero-mobile.png](screenshots/hero-mobile.png).

> **Assumption (scope):** the playable game from the first task lives at the repository root and stays untouched. The website is a self-contained project in `website/`, so neither benchmark overwrites the other. Its main “Play the prototype” calls to action open `public/play/index.html` — a static snapshot of the game's production build (`bun run build` in the repo root, copied in by `bun run sync-assets`). From the repo root, one command — `bun run dev` — brings up the game dev server and this website's dev server together via `scripts/dev-all.ts`.

---

## 1. Product and design interpretation

The brief asks for a polished marketing/info site for an indie voxel sandbox prototype — not a generic SaaS page and not a rebuild of the game. I treated the site as a **golden-hour field guide for a small world**:

- **Same world, same voice.** The palette extends the game's identity: deep ink-teal night sky, warm cream paper, amber low sun, mint highlights, blocky cream clouds and slate/leaf/sand tones. Typography is the same family as the game UI (Bricolage Grotesque for display, DM Sans for text, JetBrains Mono for field labels), bundled locally.
- **Screenshots lead.** The in-game capture is the hero visual inside a “live capture” frame with coordinates; the gallery presents both real 1440 × 900 captures full-width with expandable lightbox views and honest capture notes. Nothing is faked or mocked up.
- **Concrete, non-hyped copy.** Every claim maps to something in the prototype: seed 2026, six biomes, 16 × 96 × 16 chunks, eight hotbar blocks, 3–8 chunk view distance, 46 unit tests, the actual controls, measured capture counts. The status section explicitly separates “Working today”, “Not yet” and “Next up”.
- **Game-like details, not SaaS cards.** Hard offset block shadows, pixel-step section divider, a dark “field card” of biome swatches, a stylised desktop controller diagram, a seed-to-screen pipeline, and a hand-drawn SVG voxel horizon at the final CTA. The only gradients are the quiet sky/glow treatments; structure comes from flat colour, outlines and blocks.
- **One clear conversion path.** Every primary CTA reads “Play the prototype” and opens the playable game snapshot in a new tab; secondary CTAs move within the page.

---

## 2. Tooling choice and why

| Layer | Choice | Why |
| --- | --- | --- |
| Build / dev server | **Vite 8** | Zero-config dev server, static production build with hashed assets, relative `base: './'` for portable hosting, and an in-process preview API used by the browser audit. Existing tool in the repo and already understood. |
| Markup / content | **Hand-written semantic HTML** in `index.html` | The site is one editorial page. Putting the copy in HTML means it is readable without JavaScript, indexable, fast to first paint and simple to edit. No component runtime needed. |
| Styling | **Hand-written CSS** split into `base.css`, `sections.css`, `responsive.css` | Design tokens and shared pieces are separated from section components and breakpoints. No utility framework, no runtime CSS-in-JS, no unused CSS shipped. |
| Behaviour | **Vanilla TypeScript** (`src/main.ts`, ~3.4 kB raw) | Small progressive enhancements only: header scroll state, accessible mobile nav, scroll reveal, section spy, native-dialog lightbox. Strict TS, no `any`. |
| Runtime | **Bun** (scripts, install, tests) | Matches the existing Bun-based repo. All commands are Bun commands; `bun.lock` is committed. |
| Checks | **`bun test`** + a real-browser audit in `scripts/screenshot.ts` (`playwright-core` + installed Chrome) | Unit/static tests cover content, structure, asset sync and contrast; the screenshot script audits the production build in Chrome at desktop and mobile sizes and writes review captures. |

**Runtime dependencies: none.** Dev dependencies are only `vite`, `typescript`, `playwright-core` (for the review script) and `@types/bun`.

### Why not the alternatives?

- **React / Next.js / SvelteKit / Astro** add a framework, hydration or build conventions for a page whose only interactivity is a menu toggle and a modal. They would be heavier than needed and slower to read for reviewers. Astro would fit a large content site, but here there is a single page and plain HTML is clearer.
- **Tailwind or a component library** would speed up generic UI, but this design is bespoke (pixel-step dividers, block shadows, custom controller artwork, field card); hand-written CSS tokens are shorter and more intentional.
- **Plain HTML + CSS with zero build step** is nearly enough, but Vite gives hashed production assets, CSS bundling/minification, TypeScript checking for the interactive layer, and a consistent local dev/preview workflow. The JS is only ~1.4 kB gzipped, so this is not over-tooling.
- **Embedding Three.js / the game in the hero** would make the landing page slow and duplicate the game benchmark; a clear link to the real playable build is faster and more honest.
- **A screenshot-only `file://` flow** would not test links, dialog focus and mobile behaviour; the small Playwright script reuses the browser already required for the game's screenshots.

### Is it overkill or too limited?

Not overkill: zero runtime dependencies, one HTML file, three focused CSS layers, one tiny TS module, and four dev dependencies shared conceptually with the game project. Not too limited: strict TypeScript, automated content/contrast tests, responsive rules at 1120/1040/980/820/760/680/560/380 px, progressive enhancement, an asset-sync script and a real-browser audit that also boots the bundled game.

---

## 3. Trade-offs and assumptions

- **Separate `website/` project** instead of replacing the root game shell. The playable prototype stays intact (`bun run dev:game`, `build`, `preview` at the root keep working as before), while root `bun run dev` starts both dev servers together and the site keeps its own `package.json`, lockfile and ports (dev 5174, preview 4174).
- **Synced static copies of screenshots and the game build** live under `website/public/`. Static hosts and Vite's dev server behave differently for nested folders, so the copies make the site deployable as one folder. The trade-off is that they must be refreshed with `bun run sync-assets` when the game or its captures change. The sync script logs sources/sizes, keeps existing copies if a source is missing, and never invents placeholder images.
- **Play CTA uses `./play/index.html`** rather than `./play/`: Vite's dev server SPA-falls back `/play/` to the site's own `index.html`, while the explicit file works in dev, preview and on any static host.
- **Lossless PNG screenshots kept as-is** (2.5 MB total) rather than converting to lossy WebP/AVIF, so the site shows exactly the deliverable captures. Performance is mitigated by using the same `in-game.png` URL in hero and gallery (one cached download), `fetchpriority="high"` on the hero and `loading="lazy"` below the fold.
- **No analytics, cookies, newsletter or fake social links.** A prototype landing page with one CTA does not need them, and their absence keeps the page honest and privacy-friendly.
- **Static status/capture numbers** (46 tests, 137/141 chunks, draw calls, bundle size) are written as snapshot values from the build stamp (2026-12-15) rather than fetched at runtime. They need updating if the game changes.
- **No JS fallback:** without JavaScript the full page and both screenshots remain visible and the mobile nav wraps into the header; the lightbox triggers are real links that open the raw PNGs in a new tab. Progressively enhanced behaviour (menu disclosure, dialog lightbox, fade reveals) needs JavaScript.
- **The website tests do not run the game tests**; they test the site itself. The bundled play snapshot is built from the game's `dist/` produced by its own `bun run build` / `bun test` pipeline.

---

## 4. Implementation plan (as built)

1. **Asset pipeline** — copy real screenshots, fonts and the built game snapshot into `website/`; write `scripts/sync-assets.ts` to repeat this from the repo root.
2. **Content architecture** — one semantic document with skip link, sticky header, `<main>` and nine sections: hero, stats, pitch + field card, gallery + capture notes, features bento, controls field guide, technical highlights, development status, final CTA with SVG horizon, then footer.
3. **Visual system** — tokens, font faces, shared eyebrow/button/tag/kbd/code/reveal styles in `base.css`; section components in `sections.css`; responsive overrides in `responsive.css`.
4. **Progressive enhancement** — `src/main.ts`: header scrolled state, mobile nav toggle with `aria-expanded`, Escape/outside-click handling and focus return; scroll-spy for nav; scroll-reveal via IntersectionObserver (skipped for reduced motion); native `<dialog>` lightbox with focus restoration and raw-link fallback.
5. **Automated checks** — static structural/content/asset/contrast tests in `tests/`, then `scripts/screenshot.ts` runs the production build in real Chrome at 1440 × 900 and 390 × 844, audits 23 behaviours including booting `/play/index.html`, and saves review captures.
6. **Review loop** — captured every section at desktop and mobile widths, reviewed screenshots, fixed layout details (wrapped key cap row, inline code breaking, scrollbar gutter strip, horizon SVG composition, mobile capture scroll position) before final captures.

---

## 5. Files

```text
website/
  index.html                      Complete semantic page: header, 9 sections, footer, icon sprite, lightbox
  package.json / bun.lock         Site scripts + 4 dev dependencies, no runtime dependencies
  tsconfig.json                   Strict TS (noUnusedLocals/Parameters, noUncheckedIndexedAccess)
  vite.config.ts                  base './', dev port 5174, preview port 4174
  src/
    main.ts                       Progressive enhancements (~170 lines)
    vite-env.d.ts                 Vite client types
    styles/
      base.css                    @font-face, tokens, reset, typography, buttons, tags, kbd, reveal, divider
      sections.css                Header, hero, pitch, gallery, features, controls, tech, status, CTA, footer, lightbox
      responsive.css              Breakpoints 1120 → 1040 → 980 → 820 → 760 → 680 → 560 → 380
    assets/fonts/                 Bricolage Grotesque, DM Sans, JetBrains Mono (local WOFF2, ~172 kB)
  public/
    favicon.svg                   Original isometric block mark
    robots.txt                    Allow all
    screenshots/in-game.png       Real capture synced from ../screenshots/ (1440 × 900)
    screenshots/main-menu.png     Real capture synced from ../screenshots/ (1440 × 900)
    play/index.html + assets/     Static snapshot of the game's production build (synced from ../dist/)
  scripts/
    sync-assets.ts                Copies ../screenshots/*.png and ../dist/ into public/
    screenshot.ts                 Production preview + Chrome audit + review screenshot capture
  tests/
    site.test.ts                  18 tests for structure, content, assets, anchors and tooling
    contrast.test.ts              23 WCAG contrast checks on the palette's text pairs
  screenshots/                    Review captures written by `bun run screenshot`
    hero-desktop.png / full-desktop.png / hero-mobile.png / full-mobile.png
  README.md                       This document
```

Root repo files modified or added for the website task: `README.md` (a short pointer to this folder was appended), `package.json` (the `dev` script now runs `scripts/dev-all.ts`, with new `dev:game` and `dev:site` scripts), and the new `scripts/dev-all.ts` dev-server orchestrator. The game source, `mineclone.md`, `website.md`, build/test scripts and root screenshots are untouched.

---

## 6. Setup and run

**Prerequisites:** Bun 1.3+ (verified with 1.4.2) and a modern browser. Chrome/Chromium is needed only for `bun run screenshot`.

**Both apps with one command (from the repo root):**

```bash
bun run dev        # starts the game dev server + this website dev server together
bun run dev:site   # website dev server only (same as `bun run dev` inside website/)
bun run dev:game   # game dev server only
```

Each server's output is prefixed with `game │` or `site │` and prints its own Local URL (site: `http://127.0.0.1:5174`; game: `http://127.0.0.1:5173` by default, automatically shifted if that port is taken). Press `Ctrl+C` once to stop both. On a fresh clone the orchestrator runs `bun install` in `website/` first if website dependencies are missing. The site's Play buttons still open the bundled snapshot; open the URL printed next to `game` to use the live, hot-reloading game dev server.

**Website-only commands (from `website/`):**

```bash
cd website
bun install          # installs Vite, TypeScript, playwright-core, @types/bun
bun run dev          # http://127.0.0.1:5174
bun run build        # typecheck + sync assets + production build into website/dist/
bun run preview      # serve website/dist/ at http://127.0.0.1:4174
bun run typecheck    # tsc --noEmit
bun test             # static/site + contrast tests
bun run check        # typecheck + tests
bun run screenshot   # build, then audit the production build in Chrome and save review captures
bun run sync-assets  # refresh screenshots + game snapshot from the repo root
```

The sync steps inside `bun run build` are harmless when the root project is absent: existing copies in `public/` are kept and a message explains what was skipped.

---

## 7. Build and preview

- `bun run build` outputs a fully static `website/dist/` (HTML, hashed CSS/JS, three local fonts, `screenshots/`, `play/`, `favicon.svg`, `robots.txt`). Deploy that folder to any static host; `base: './'` means it also works from a sub-path.
- `bun run preview` serves the production build locally on `127.0.0.1:4174` (Vite picks another port if 4174 is taken).
- `bun run screenshot` requires a prior or automatic build; it refuses to run if `dist/index.html` is missing.

---

## 8. Screenshots: where they live and how they are used

| File | Source | Used in |
| --- | --- | --- |
| `public/screenshots/in-game.png` | Synced from repo-root `screenshots/in-game.png` | Hero framed visual, gallery item 01, lightbox (opens full size) |
| `public/screenshots/main-menu.png` | Synced from repo-root `screenshots/main-menu.png` | Gallery item 02, lightbox (opens full size) |

- **To update them:** replace the real captures in the repo-root `screenshots/` (for example by re-running the game's `bun run screenshot`), then run `bun run sync-assets` in `website/` and commit the refreshed copies. `tests/site.test.ts` asserts that the synced copies are byte-identical to the root captures when the root folder exists, so stale copies are caught by `bun run check`.
- **If a screenshot is missing:** `sync-assets.ts` prints an explicit message and keeps whatever copy is already in `public/screenshots/`; it never generates a fake or placeholder image. To add one manually, place real 1440 × 900 PNGs at `website/public/screenshots/in-game.png` and `main-menu.png` (the gallery markup and alt text are already in `index.html`).
- **Review captures:** `bun run screenshot` writes `website/screenshots/hero-desktop.png`, `full-desktop.png`, `hero-mobile.png` and `full-mobile.png` from the production preview. These are separate from the real game screenshots used by the page.

Alt text is real and descriptive: the in-game capture describes the summit view, bay, far shore, sun and HUD; the menu capture describes the title panel, live forest backdrop and world snapshot card. Hero and gallery `<img>` elements declare `width="1440" height="900"` and an `aspect-ratio` box to prevent layout shift.

---

## 9. Accessibility notes

- **Semantics:** one `<h1>`, section `<section aria-labelledby>` with `<h2>`s, `<article>`/`<aside>` for cards, `<nav aria-label="Primary">`, `<main>`, `<footer>`, definition lists for stats/controls, `<kbd>` for keys, `<figure>`/`<figcaption>` for screenshots.
- **Keyboard & focus:** a “Skip to content” link is the first focusable element; every link/button has a visible `:focus-visible` outline in a context-appropriate high-contrast colour; the mobile nav toggle manages `aria-expanded`/`aria-controls`, closes on Escape (returning focus), outside pointer-down, link choice and viewport resize.
- **Lightbox:** uses native `<dialog>.showModal()`, which traps focus and closes on Escape; the close button is a real button; focus is restored to the originating screenshot link on close; body scroll is locked with scrollbar compensation to avoid layout shift. Without JavaScript the same triggers are ordinary links that open the PNG in a new tab.
- **Images:** meaningful alt text on all content images (lightbox placeholder alt is filled from the trigger when opened); decorative icons, SVG sprites and the horizon illustration are `aria-hidden="true"`.
- **Motion:** `prefers-reduced-motion: reduce` disables smooth scrolling, animations and transitions; scroll reveal is skipped entirely for those users and content is never gated behind animation.
- **Colour contrast:** 23 key text/background pairs are asserted in `tests/contrast.test.ts` at ≥ 4.5:1 for body/small text and ≥ 7:1 for display/primary pairs (measured ratios: 17.4 cream on ink, 11.1 soft body on ink, 7.9 muted labels, 13.6 ink on cream, 9.8 primary button, 5.8–6.7 feature numbers, etc.).
- **Text sizing & zoom:** body copy is 16–17 px+; the smallest labels (mono eyebrows, tags, captions) stay at ~12–13 px; layouts use fluid `clamp()` sizes and reflow without horizontal overflow at 390 px.
- **Honest gaps:** no formal screen-reader session (NVDA/VoiceOver) or forced-colours testing was performed; keyboard focus, ARIA state, contrast and zoom/reflow were verified through code review, automated checks and the real-browser audit.

---

## 10. Performance notes

- **Zero runtime dependencies and minimal JavaScript.** `src/main.ts` ships as **3.37 kB raw / 1.42 kB gzip**; there is no framework, hydration, font loader or animation library.
- **Production build sizes** (from `bun run build` in `website/`): `index.html` 60.2 kB raw / **13.6 kB gzip** (includes the inline SVG icon sprite), CSS 42.3 kB raw / **9.26 kB gzip**, JS 3.37 kB raw / **1.42 kB gzip**, three local WOFF2 fonts **172 kB** total, plus the static `play/` snapshot (~811 kB) and two lossless PNG captures (2.5 MB combined). The page loads only the in-game capture eagerly; the menu capture and duplicate in-game gallery image are lazy-loaded / cached.
- **No network requests to third parties:** fonts, favicon, screenshots and scripts are local; there are no trackers, analytics or CDN calls.
- **Stable layout:** explicit `width`/`height` and aspect ratios on images, `font-display: swap` with local fonts, and scroll reveals that animate only `opacity`/`transform` (no layout-triggering properties).
- **Cheap rendering:** CSS uses flat colours, borders and small `box-shadow`s; only the header uses `backdrop-filter`; decorative animations (floating squares, live dot) are tiny and disabled under reduced motion.
- **HTML payload note:** the 60 kB HTML is larger than a typical page because all copy, inline SVG icons and the horizon artwork live in the document, saving several render-blocking requests; gzip brings it to 13.6 kB.

---

## 11. Verification checklist

Everything below was actually run in this environment on 2026-12-15 (Linux, Bun 1.4.2, Vite 8.4.4, TypeScript 7.0.2, Chrome 159 headless).

| Requirement | Result | Evidence |
| --- | --- | --- |
| Local setup works | ✅ | `cd website && bun install` → 25 packages installed in ~0.5 s |
| Dev server works (site alone and both together) | ✅ | Root `bun run dev` brought up both servers with prefixed logs: game HTTP 200 (`LUMENVALE — Creative Voxel Sandbox`, `/src/main.ts` 200) and website HTTP 200 (`LUMENVALE — A pocket-sized voxel sandbox`, `/src/main.ts` 200, `/play/index.html` 200); in this environment the game shifted to 5176 because 5173/5175 were held by the T3 harness and the site took 5174, each printing its real URL. Terminating the orchestrator stopped both Vite processes cleanly (no leftovers). `bun run dev:site` standalone on 5174 returned HTTP 200 with the site title, and `bun run dev -- --port 5195 --strictPort` inside `website/` returned HTTP 200 for `/`, `/src/main.ts` and `/play/index.html` |
| Production build works | ✅ | `bun run build` → typecheck + sync-assets + Vite build (7 modules, ~59 ms), sizes above |
| Preview works | ✅ | `bun run preview -- --port 4194 --strictPort` → `/` 200, hashed JS/CSS 200, `/robots.txt` 200, `/play/index.html` 200; screenshot audit runs against the Vite preview server |
| `bun run check` works | ✅ | `tsc --noEmit` clean; **41 tests pass, 0 fail** across 2 files (~11 ms, 242 `expect()` calls) |
| `bun run screenshot` works | ✅ | **23/23** browser checks passed, zero console/page errors, 4 review captures saved |
| Framework/tooling choice justified | ✅ | Sections 2–3 above |
| Hero section | ✅ | `.hero` with h1, lead, CTAs, real in-game screenshot, meta chips; visible in `hero-desktop.png` |
| Game pitch | ✅ | `#valley` — “A small world with a long horizon.” + three principles + biome field card |
| Screenshot/showcase section | ✅ | `#gallery` — both real captures, captions, capture notes, expandable lightbox |
| Features section | ✅ | `#features` — seven cards covering terrain, biomes, trees/beaches/mountains/caves, editing, movement, sky/clouds/water, streaming/settings, capture |
| Controls section | ✅ | `#controls` — controller illustration + keyboard-focusable text list of every control |
| Technical highlights | ✅ | `#tech` — pipeline strip + six engineering notes + measured-at-capture strip |
| Development/status section | ✅ | `#status` — Working today (8), Not yet (6), Next up (4), Build stamp |
| Call-to-action section | ✅ | `#play` — “The sun is low. The valley is yours.” + Play CTA + SVG horizon |
| Footer | ✅ | Brand, tagline, three link/info columns, disclaimer, back-to-top |
| Responsive | ✅ | Breakpoints 1120/1040/980/820/760/680/560/380; browser audit confirms no horizontal overflow at 1440 and 390; manual captures reviewed at 1440, 1024, 768 and 390 widths |
| Semantic HTML | ✅ | Landmarks, sections labelled by headings, one h1, lists, figure/figcaption, dl, kbd; `tests/site.test.ts` |
| Accessible links/buttons | ✅ | Focus-visible styles, skip link, mobile nav aria state + Esc/focus return, native dialog lightbox with Esc/close/backdrop/focus restore — all exercised in the browser audit |
| Images have alt text | ✅ | 3 content images with long descriptive alt; test asserts alt/size on all 4 `<img>` elements; browser confirms real images decode at 1440 × 900 |
| Colour contrast considered | ✅ | `tests/contrast.test.ts`: 23 pairs pass ≥ 4.5:1 (body) or ≥ 7:1 (display/buttons) |
| Avoids unnecessary heavy dependencies | ✅ | No runtime dependencies; devDependencies limited to Vite, TypeScript, playwright-core, @types/bun |
| Uses real screenshots if available | ✅ | `in-game.png` and `main-menu.png` are byte-identical to the repo-root captures (tested) and rendered in hero/gallery/lightbox |
| Missing screenshots handled honestly | ✅ | No placeholder or generated imagery exists; `sync-assets.ts` reports missing sources instead of faking them; README documents the exact public paths |
| No fake compliance or placeholder-only sections | ✅ | Every section has real copy, real screenshots or real game data; no lorem ipsum, TODOs or “coming soon” (tested) |
| Internal links & CTA targets | ✅ | All in-page anchors resolve (test + browser); 4 `./play/index.html` links open a snapshot that serves HTTP 200 and boots to the game's Frostpeak Highlands menu in the audit |
| No external runtime requests | ✅ | Static test forbids `http(s)` in `src`/`href`/CSS `url()`; no analytics or third-party embeds |

**Browser audit summary (`bun run screenshot`):** 23 checks — one h1 + all sections present, anchors resolve, no desktop/mobile overflow, 32/32 scroll reveals on both breakpoints, all four screenshot references decode at 1440 × 900, section spy marks the active nav link, in-game lightbox opens with title/caption/full-size image, Escape closes it and restores focus, main-menu screenshot loads, close button and backdrop dismiss work, `Play the prototype` responds 200 and the bundled game boots to its menu with `spawn.biome = highlands`, mobile nav toggle/Escape/link-jump work, mobile lightbox fits the viewport, page is at scroll top with body focus before captures, and the console is clean.

**Review captures** (written to `website/screenshots/`):

| File | Dimensions | Size |
| --- | --- | --- |
| `hero-desktop.png` | 1440 × 900 | ~0.46 MB |
| `full-desktop.png` | 1440 × 10,595 | ~3.9 MB |
| `hero-mobile.png` | 390 × 844 | ~0.16 MB |
| `full-mobile.png` | 390 × 18,271 | ~2.3 MB |

---

## 12. Limitations and suggested next improvements

**Limitations**

- **One-page site with static copy.** No blog, changelog page or press kit; content edits happen directly in `index.html`.
- **Snapshot freshness depends on a manual sync.** `public/play/` and `public/screenshots/` are synced copies; after rebuilding the game you must run `bun run sync-assets`. Numbers in the copy (46 tests, capture counts, bundle size) are also static snapshot values.
- **Play CTA has no hosted URL.** It launches the bundled snapshot rather than an external store/live service; if `public/play/` is removed the links will 404 (the sync script warns about this).
- **PNG weight.** The two real captures total about 2.5 MB. They are not compressed to WebP/AVIF in order to keep the deliverable captures byte-for-byte; on slow connections the first meaningful paint of the hero image waits on a 1.24 MB PNG.
- **Only two real captures exist.** Both are used, with the in-game frame appearing in the hero, the gallery and the lightbox; a richer showcase would need additional real gameplay shots (night, cave, building).
- **Accessibility coverage is partial.** Automated contrast tests, semantic markup, focus handling and reduced-motion support are in place, but no screen-reader walkthrough or forced-colours mode test was done.
- **No JavaScript-free lightbox/menu animation.** Without JS the nav wraps and screenshots open as raw files; that is intentional and functional, but not as polished.
- **No image CDN / responsive `srcset`**, no themed light-mode variant, no internationalisation.

**Next improvements**

1. Generate AVIF/WebP derivatives with `<picture>` fallbacks and responsive `srcset`s while keeping the original PNGs as the canonical sources.
2. Add a CI check (or Vite plugin) that runs the game build + `sync-assets` automatically, and fail if synced assets are stale.
3. Add a short “Field notes / changelog” section or page fed by real version entries instead of static stamp lines.
4. Capture two or three additional real screenshots (cave, underwater, built structure) for a fuller gallery.
5. Run a screen-reader and forced-colours pass; add print stylesheet and social preview image (`og:image`).
6. Optionally compress the inline SVG sprite and scope fonts to the weights actually used to trim the remaining payload.

---

## 13. Honest self-critique

**What works well**

- **Identity:** the site feels like the same product as the game — warm golden-hour game shots against ink/teal chrome, chunky block shadows, pixel accents and field-guide voice — without looking like a generic dark SaaS template.
- **Content:** almost every sentence is tied to a real implementation detail (biomes, chunk size, controls, measured capture stats, test count), and the status section is candid about what the prototype does not do yet.
- **Engineering restraint:** zero runtime dependencies, 1.42 kB gzipped JS, semantic HTML, three readable CSS layers, and real automated checks for structure, contrast, asset sync, responsive overflow, keyboard/dialog behaviour and the CTA destination.
- **The CTA is real:** the primary button opens an actual, playable build of LUMENVALE, and the audit boots it to the title screen rather than merely checking for a 200 response.

**Where it falls short**

- **The page is long.** At ~10,600 px on desktop and ~18,300 px on mobile it is a thorough scroll; the mobile full-page capture is especially tall. The section rhythm is varied, but a stricter edit (merging the stats strip or trimming one feature card) could make it tighter.
- **Hero repeats in the gallery.** With only two real captures, the in-game image is both the hero and the main gallery piece. It works, but the gallery's impact would be stronger with more distinct real material.
- **Image weight is the main performance compromise.** Keeping 2.5 MB of lossless PNG is defensible for authenticity and clarity, yet on a slow connection the hero image is the bottleneck; responsive compressed variants are the obvious fix.
- **Static numbers age quickly.** “46 unit tests”, “137 chunks”, “141 chunks · 135 draw calls” are true today but brittle if the game evolves; a small data file or generated snippet would keep them honest automatically.
- **The controller artwork is illustrative, not literal.** The keyboard and mouse card is a stylised summary; some keys shown there (F, H, Enter) are repeated in the semantic list below, and the decorative diagram hides at no point but wraps its keys on narrow phones.
- **No screen-reader/real-device testing.** The accessibility work is grounded in markup, focus management and measured contrast, but not verified with assistive technology or on physical iOS/Android hardware; mobile testing was Chrome DevTools emulation at a 390 × 844 viewport.
- **Benchmark-local assets.** The play link and screenshots rely on copied files rather than a deploy pipeline, so the site is only as fresh as the last `bun run sync-assets`. Documented and test-guarded, but easy to forget if the repo is edited outside this workflow.

Overall, I think this is a focused, fast and honest marketing site that shows off the prototype with real material and a working path to play it; the most valuable next steps are lighter image delivery and making the sync/content snapshot automatic.
