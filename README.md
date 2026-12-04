# Loamlight

A small browser voxel sandbox prototype: procedurally generated terrain, creative
flight, gravity-based movement, block breaking and placing, a menu and HUD, and a
one-command screenshot workflow. The repository also contains the game's marketing
site (`site/`), built from the real screenshots.

Loamlight is an original prototype. All textures, icons and sounds are generated
in code; there are no image or audio files, and nothing is taken from any other game.

![In game](screenshots/in-game.png)

## Quick start

Requires [Bun](https://bun.com) (developed with 1.4.2) and a desktop browser with WebGL 2.

```bash
bun install        # install dependencies
bun run start      # game at http://localhost:5173 and site at http://localhost:5174
```

`bun run start` runs both development servers together, prefixes each one's output
with `game` or `site`, and stops both on Ctrl-C. To run only one of them:

```bash
bun run dev         # the game on http://localhost:5173
bun run site:dev    # the site on http://localhost:5174
bun run build       # production build of the game into dist/
bun run preview     # serve that build at http://localhost:4173
```

Checks:

```bash
bun run typecheck  # tsc --noEmit (strict) for the app and for scripts/tests
bun run test       # unit tests (Bun's test runner)
bun run check      # typecheck + test + build
bun run smoke      # end-to-end test in headless Chromium (needs a browser, see below)
bun run shots      # capture screenshots/main-menu.png and screenshots/in-game.png
```

The dev, build and preview scripts run Vite on Bun's runtime (`bun --bun vite`), so
Node.js is not needed.

## Website

The marketing site for the game lives in `site/`. It is a separate small app in the
same repository, so the two can be built and deployed independently.

`bun run start` (above) already includes the site's dev server. The site-specific
commands are:

```bash
bun run site:dev      # http://localhost:5174 (the Play buttons link to the game dev server on :5173)
bun run site:build    # builds the game, prepares images, builds the site into site/dist
bun run site:preview  # serves site/dist at http://localhost:4174
bun run site:review   # screenshots of the page at desktop and phone sizes, plus an audit
bun run site:check    # typecheck + site:build
```

- **What is on the page:** hero, a short pitch with four numbers, the two game
  screenshots, eight features, the full controls list, a "how it works" section for
  developers, an honest status section, a call to action and a footer.
- **Where the game is:** `bun run site:build` copies the game's production build to
  `site/dist/play/`, so the Play buttons work from any static host with no extra
  configuration. Set `VITE_GAME_URL` to point them at a game hosted elsewhere.
- **Screenshots:** `bun run site:assets` (run automatically by `site:dev` and
  `site:build`) turns `screenshots/in-game.png` and `screenshots/main-menu.png` into
  WebP variants at 640, 960, 1280 and 1600 px wide, plus a 1200×630 link preview
  image. The page uses `srcset` so a phone loads about 40 kB and a large display at
  most 192 kB, instead of the 0.8 to 1.3 MB PNG.
- **If a screenshot is missing:** the build still succeeds. The page shows a clearly
  labelled placeholder in its place, hides the full-size button for it, and says in
  the section intro that the screenshots are not in this build. Capture them with
  `bun run shots` and rebuild to replace the placeholders.
- **Deploying:** upload the contents of `site/dist` to any static host. Asset URLs
  are relative, so it also works from a sub-folder.

### Why the site is plain HTML, CSS and a little TypeScript

The site is one page of static content, so it is written as semantic HTML with
modern CSS, plus 1.7 kB of TypeScript for two things that need scripting: the
screenshot fallback and a full-size viewer. Vite, already in the repository for the
game, builds it. A visitor downloads no framework and almost no JavaScript.

| Option | Why not |
| --- | --- |
| Astro, Next.js, SvelteKit | A second build system and a set of dependencies for a single page. If the site grows to many pages, a blog or a CMS, Astro is the natural next step |
| React or another UI framework | Nothing on the page has state that would justify a runtime |
| A static site generator with Markdown content | The copy is a few hundred words and reads better next to the markup it describes |
| `sharp` for image conversion | Its native addon fails to load under Bun in some environments (including the one this was built in). The WebAssembly codecs from jsquash behave the same everywhere and finish in about two seconds |

## Controls

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` (or arrow keys) | Move |
| Mouse | Look around (click the game to capture the mouse) |
| `Space` | Jump · swim up · fly up |
| `Space` `Space`, or `F` | Toggle flight |
| `Shift` | Sprint on foot · fly down |
| Left click (hold) | Break the targeted block |
| Right click (hold) | Place the selected block |
| Middle click | Pick the targeted block into the hotbar slot |
| `1`–`9`, mouse wheel | Select hotbar slot |
| `E` | Open the block palette (21 blocks) |
| `P` | Save a screenshot (PNG) |
| `F1` / `F3` | Hide the HUD / toggle the performance readout |
| `Esc` | Pause, release the mouse |

The same list is in the game under **Controls** (main menu and pause menu).
Settings (view distance, mouse sensitivity, field of view, invert Y, clouds,
performance readout, sound) apply immediately and are remembered in the browser.

## Screenshots

`screenshots/main-menu.png` and `screenshots/in-game.png` in this repository were
captured from the running game by `bun run shots`.

### Automatic (recommended)

```bash
bunx playwright install chromium   # once: download the browser Playwright drives
bun run shots
```

The script builds the project, serves `dist/`, opens it in headless Chromium at
1600×900, waits until the world is fully meshed, and saves what the page renders.
Nothing is composited or drawn by the script.

Options (environment variables):

| Variable | Meaning |
| --- | --- |
| `SHOTS_URL` | Capture from a server that is already running, e.g. `http://localhost:5173` (skips build and preview) |
| `SHOTS_SEED` | World seed, default `loamlight` |
| `SHOTS_DIR` | Output folder, default `screenshots/` |
| `CHROME_PATH` | Use an installed Chrome/Chromium instead of Playwright's download |

On a machine without a GPU the browser falls back to software rendering, which
works but takes a few seconds per screenshot.

### Manual

1. `bun run dev` and open http://localhost:5173. Wait for the Play button to say
   "World ready", then capture the window as `screenshots/main-menu.png`.
2. Click **Play**. The default spawn is chosen for its view; the HUD, hotbar and
   crosshair are part of the screenshot. Capture as `screenshots/in-game.png`.
3. In game, `P` (or **Save screenshot** in the pause menu) downloads a PNG named
   `loamlight-<date>-<time>.png` to the browser's download folder. Browsers do not
   let a page write into the project folder, so that file has to be moved or renamed
   by hand. It contains the 3D view without the DOM HUD.

### URL parameters

| Parameter | Effect |
| --- | --- |
| `seed=<text>` | World seed (default `loamlight`) |
| `autostart=1` | Skip the menu and play without pointer lock. For automation and embeds; clicking the view captures the mouse as usual |
| `hud=0` | Start with the HUD hidden |
| `pose=x,y,z,yaw,pitch` | With `autostart=1`: camera position (blocks) and angles (degrees) |

While `autostart=1` is active the page exposes a small read-only API on
`window.loamlight` (`state()`, `menuReady()`, `worldReady()`, `stats()`,
`player()`, `blockAt(x, y, z)`, `target()`, `setPose(...)`). The capture and smoke
scripts use it to wait for the right moment and to check what happened.

## What is in the prototype

- **World**: deterministic from a seed. Height comes from continentalness, hill and
  mountain noise fields; biomes (meadow, forest, maple grove, pine taiga, desert,
  highlands, snowcap, shore, open water) from temperature, moisture and height.
  Trees are placed per 6×6 cell and cross chunk borders; caves are carved with 3D
  noise (tunnels that can break through the surface, caverns that stay underground).
- **Chunks**: 16×96×16 columns, generated and meshed nearest-first within a time
  budget per frame, unloaded when out of range. Only faces next to a non-opaque
  block are meshed, with per-vertex ambient occlusion and a heightmap-based
  skylight estimate.
- **Blocks**: 21 types plus air. Breaking and placing write to the chunk data; the
  chunk and any neighbour sharing the touched corner are remeshed in the same
  frame. Edits are stored as a diff against the generated world, kept when chunks
  unload, and saved per seed in `localStorage`.
- **Player**: AABB collision against the block grid, gravity, jumping, sprinting,
  swimming, creative flight, voxel ray casting for the 6-block reach.
- **Look**: procedural 16×16 textures in a texture array, distance fog that ends
  inside the loaded radius, gradient sky with a square sun, drifting block clouds,
  translucent water with a lowered surface.
- **Interface**: main menu over the live world, pause menu, controls and settings
  panels, block palette, hotbar with isometric block icons, mode indicator.

## Tooling: why this stack

**Three.js + TypeScript + Vite, with Bun as package manager and script runner.**

- **Three.js** (rendering only). A voxel world is a handful of large vertex
  buffers, a camera, a few shader materials and an instanced mesh. Three.js gives
  exactly that, plus correct WebGL state handling, buffer disposal and frustum
  culling, for about 150 kB gzipped. The chunk shader, mesher, ray caster and
  physics are all project code; no engine is involved.
- **Vite** (dev server, production build, preview). It is the smallest tool that
  gives a reliable dev/build/preview workflow for a TypeScript app. Bun's own
  bundler would work for `build`, but there is no supported `preview`, and the dev
  server story is thinner.
- **TypeScript, strict.** The mesher, noise and physics code is index-heavy and
  easy to get subtly wrong; the compiler catches that. No `any` in the codebase.
- **Plain DOM for the UI.** The interface is a menu, a few panels and a HUD. A UI
  framework would add a runtime and a build step for a few dozen elements, so the
  UI is one module that builds its markup once and exposes typed setters.
- **Bun.** `bun install`, `bun test` and `bun run <script>` cover everything, for
  the game and the site. The extra dev dependencies are Playwright (screenshots,
  smoke test, page review) and the jsquash image codecs (site images).

Alternatives considered:

| Option | Why not |
| --- | --- |
| Raw WebGL 2 | Saves the three.js dependency, but means hand-writing matrix math, shader compilation, buffer lifecycle and context-loss handling. More code to own for no visible gain in a prototype |
| Babylon.js or a game engine (PlayCanvas, Godot web export) | Much larger than the problem. The game has no physics engine, animation system or asset pipeline needs |
| React / Svelte | The UI has no data-flow complexity worth a framework. The HUD updates a few text nodes ten times a second |
| No bundler (Bun's HTML server) | Works, but `preview` of a production build and CSS/font asset handling are less established |
| ESLint / Prettier | Not added. `tsc` with `strict`, `noUnusedLocals`, `noUnusedParameters` and `noImplicitReturns` covers what a linter would catch here, and the code is formatted consistently by hand |

## Project layout

```
index.html                 app shell: canvas + UI root
src/
  main.ts                  boot, URL parameters, fatal error screen
  style.css                UI styles
  game/
    Game.ts                frame loop, state machine, wiring
    config.ts              world and player constants
    settings.ts            persisted settings
    debug.ts               window.loamlight types
  world/                   no WebGL imports; unit tested
    noise.ts               hashing, PRNG, simplex noise
    terrain.ts             height, biomes, caves, trees
    chunk.ts, world.ts     chunk storage, edits, budgeted loading
    mesher.ts              chunk geometry (face culling, AO, skylight)
    blocks.ts, textures.ts block registry, procedural tiles
    spawn.ts               spawn point and facing selection
  render/                  three.js: renderer, materials, atlas, sky, clouds, selection, icons
  player/                  physics and voxel ray casting
  core/input.ts            keyboard, mouse, pointer lock
  ui/UI.ts                 menu, panels, palette, HUD, toasts
  audio/sfx.ts             synthesised sound effects
  util/screenshot.ts       canvas → PNG download
scripts/
  dev.ts                   runs the game and site dev servers together
  capture.ts               screenshots/main-menu.png, screenshots/in-game.png
  smoke.ts                 end-to-end test of the game in headless Chromium
  site-assets.ts           font and responsive screenshot variants for the site
  review-site.ts           screenshots and audit of the landing page
  browser.ts               shared Playwright / server helpers
site/
  index.html               the landing page
  vite.config.ts           site build: Play links, bundles the game under /play/
  src/main.ts              screenshot fallback and full-size viewer
  src/styles/              tokens, base, layout, components
tests/                     unit tests for noise, terrain, world, mesher, physics, ray casting, textures
```

`site/public`, `site/dist` and `site/review` are generated and ignored by git.

## Performance

Measured in this repository's development environment (Bun 1.4.2, headless
Chromium with software rendering; 16 CPU cores, no GPU):

| Item | Value |
| --- | --- |
| Chunk generation | about 0.7 ms per chunk |
| Chunk meshing | about 1.2 ms per chunk |
| Default view distance (8 chunks) | 361–400 chunks loaded, about 145 draw calls and 440k triangles in the spawn view |
| Full load at view distance 8 | about 1.5 s (6 ms of generation/meshing per frame while playing) |
| Vertex format | 10 bytes per vertex (Int16 position, Uint8 UV, layer, light) plus indices |
| Block data | 24.6 kB per chunk |
| Production bundle | 608 kB JavaScript (158 kB gzipped), 10 kB CSS, 25 kB fonts |
| Leak check | after seven 760-block hops the chunk count stayed at 361 and live geometries stayed between 157 and 227; JS heap about 40 MB |

Frame rate could not be measured meaningfully here: software rendering at
1600×900 ran at 12–19 fps, which says nothing about a real GPU. The draw-call and
triangle counts above are what a GPU has to handle.

Design choices that keep it light: one opaque mesh and one water mesh per chunk
(no per-block objects), frustum culling per chunk, a single instanced draw call for
all clouds, no per-frame allocations in the mesher's hot loop, time-sliced
generation, and a pixel ratio capped at 2.

Website (production build in `site/dist`):

| Item | Value |
| --- | --- |
| HTML | 31 kB (6.8 kB gzipped) |
| CSS | 13 kB (3.7 kB gzipped) |
| JavaScript | 1.7 kB (0.8 kB gzipped), no framework |
| Display font | 12 kB, preloaded; body text uses the system font |
| In-game screenshot | 39 / 77 / 125 / 192 kB at 640 / 960 / 1280 / 1600 px wide |
| Main menu screenshot | 25 / 46 / 70 / 102 kB at the same widths |
| Requests | none to third parties; the game under `/play/` only loads when Play is clicked |

Images below the fold are lazy-loaded, every image has explicit dimensions (no
layout shift), and the full-size viewer loads its image only when opened.

## Verification

Commands run in this environment, all passing:

| Command | Result |
| --- | --- |
| `bun install` | 33 packages |
| `bun run dev` | serves on :5173; page loads and reaches play in headless Chromium |
| `bun run start` | both servers start; the site and the game load with no page errors; Ctrl-C stops both |
| `bun run build` | `dist/` with one JS file, one CSS file, three font files |
| `bun run preview` | HTTP 200 on :4173 |
| `bun run typecheck` | no errors |
| `bun run test` | 54 tests pass |
| `bun run smoke` | 37 checks pass (click Play, pointer lock, look, walk, break, place, hotbar, wheel, flight, double-tap, palette, pause, settings, screenshot download, reload persistence, reset, quit) |
| `bun run shots` | writes both screenshots |
| `bun run site:dev` | serves on :5174; Play links point at the game dev server; both screenshots load |
| `bun run site:build` | `site/dist` with the page, its assets and the game under `play/` |
| `bun run site:preview` | HTTP 200 on :4174 |
| `bun run site:review` | 16 checks pass at 1440×900 and at 390×844; screenshots in `site/review/` |
| `bun run site:check` | typecheck and build pass |

Also checked by hand: the game loads and reaches play from `/play/`; with one
screenshot removed from `screenshots/`, the site still builds and shows the
labelled placeholder for it.

Checklist:

- [x] `bun install`, `bun run start`, `bun run dev`, `bun run site:dev`, `bun run build`, `bun run preview`, `bun run site:preview` work
- [x] `bun run typecheck`, `bun run test`, `bun run check`, `bun run smoke` work
- [x] Bun is the package manager and runs every script
- [x] Main menu, in-game HUD, pause menu, settings, controls panel
- [x] Procedural, seeded terrain with chunk loading by view distance
- [x] Block data supports edits; edits persist across chunk unloads and reloads
- [x] Visible-face meshing with AO; chunk meshes disposed on remesh and unload
- [x] Gravity, jumping, swimming, creative flight, mouse look
- [x] Block breaking and placing, 9-slot hotbar, palette, pick block
- [x] View distance and mouse sensitivity settings, applied immediately
- [x] Sky gradient, sun, procedural clouds
- [x] Trees, hills, mountains, beaches, water, caves
- [x] Controls documented in the UI and here
- [x] Screenshot workflow documented; both screenshots captured from the real game
- [x] No placeholder screenshots or stubbed systems
- [x] Website has hero, pitch, screenshot showcase, features, controls, technical highlights, status, call to action and footer
- [x] Website is responsive (checked at 390 px and 1440 px, no horizontal overflow)
- [x] Website uses semantic HTML, named links and buttons, alt text, a skip link and visible focus styles
- [x] Website text contrast audited at WCAG AA; no text under 14 px; reduced motion respected
- [x] Website ships no framework and 1.7 kB of script
- [x] Website uses the real game screenshots, and labels placeholders honestly when they are missing

## Limitations

- Desktop only. Mouse look needs pointer lock; there are no touch controls. The
  layout stays usable in a small window, but the game is not playable on a phone.
- Water is static: it does not flow when you dig next to it, and placing a water
  block makes a single still block.
- Lighting is an approximation (face shading, ambient occlusion, a per-column
  skylight estimate). There are no dynamic lights, and deep overhangs can look
  darker than they should.
- No survival mechanics: no health, inventory, crafting, mobs or day/night cycle.
- The `P` screenshot is the 3D canvas only; the DOM HUD is not part of it.
- Edits live in this browser's `localStorage`, per seed. Clearing site data
  removes them, and they do not transfer between browsers.
- Not tested on a physical GPU or in Firefox/Safari. Everything above was run in
  headless Chromium.
- Playwright is pinned to 1.65.0 so that its browser build matches the one
  installed in this environment.- The website is a single English page with no analytics, no CMS and no light
  theme. Its "Play" buttons need the game: in development `bun run start` runs
  both, in a build the game is bundled under `/play/`.
- The page audit is a basic automated check (structure, names, alt text, text
  size, contrast, overflow). It is not a substitute for testing with a screen
  reader.

## Possible next steps

1. Greedy meshing to cut triangle counts on large flat areas.
2. Flood-fill light propagation for proper cave and overhang lighting.
3. Simple water flow when a block next to water is removed.
4. Break particles and a held-block view model for more game feel.
5. Touch controls (virtual stick, tap to break, long-press to place).
6. Export/import of edits as a file, so worlds can be shared.
7. Touch/mobile layout for the menu, and a full-screen toggle.

## Honest self-critique

- The spawn finder is a hand-tuned heuristic. It was checked by eye on the default
  seed and a handful of others; it can still pick a mediocre view.
- The default seed and the cloud pattern were art-directed so the first
  impression is good. Other seeds get the same systems, not the same composition.
- The smooth skylight makes tree shadows and cave mouths look right, but it is a
  per-column guess and shows its limits under large overhangs.
- Leaves keep their inner faces, which looks better but roughly doubles the
  triangles in forests. Greedy meshing would help more than any other single
  change.
- The smoke test sends mouse movement and button presses as DOM events, because
  the automation API cannot produce relative motion under pointer lock. Keyboard
  input, pointer lock itself and all UI clicks are real.
- Three.js is most of the bundle. A hand-written WebGL renderer could be half the
  size, at the cost of a few hundred lines of infrastructure.- The website's copy is mine, written from the game's README. It has not been
  read by anyone else, and the "likely next steps" are my guesses at the roadmap,
  not commitments.
- The website reuses the game's palette and pixel font, so it looks like the
  product, but it is still a dark, text-heavy page: the screenshots carry most of
  the visual weight, and there are only two of them.
- On a phone the navigation wraps onto three rows, so the header scrolls away
  instead of staying pinned. A menu button would be tidier.
