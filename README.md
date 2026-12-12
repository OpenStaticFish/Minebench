# Sunvale

A first-person creative sandbox for desktop browsers. The menu overlooks the same
editable valley you enter with **Play**. Follow the river, fly to the snow line,
or build on the ridge. The windmill is made of blocks; breaking its hub stops
the sails. Returning to the menu keeps your position and edits for this tab's
current session. **Reloading resets the world and settings.**

## Run locally

Use Bun (tested with 1.4.2). The website works at desktop and mobile widths;
the game needs a desktop browser with WebGL 2, mouse and keyboard. Run from
the repository root:

```bash
bun install
bun run dev
```

Open the local URL printed by Vite for the website (`/`). **Play in browser**
opens the game (`/play/`). Wait for “Growing the valley…” to clear and select Play.
Use a normal browser tab if an embedded preview denies pointer lock. Stop the
server with Ctrl+C. For the production version:

```bash
bun run check
bun run build
bun run preview
```

`check` runs strict TypeScript and Bun's tests. `build` writes `dist/`; `preview`
serves that build. Rebuild after changes before testing preview. To publish,
serve the contents of `dist/` at the root of a static host with directory index
support (`/play/` resolves to `play/index.html`). No application server is needed.

## Website

The homepage is a short illustrated field guide. It opens on the actual
starting ridge, explains what players can do, and gives them a way into the
game before asking them to read technical notes. The game and page share a
pixel wordmark. The field guide pairs original pixel illustrations with a
more readable sans serif for instructions.

**Approach:** keep the game as a separate entry → prepare the real captures →
build a static guide with enhanced navigation and gallery → verify both
entries and missing-image behavior. The existing Bun/Vite pipeline handles
two HTML pages, bundling, local fonts, asset URLs and TypeScript. A second
static-site generator or hydrated UI framework would add tooling and runtime
state to one page. A completely unbuilt folder would lose that asset pipeline
and duplicate the game's wordmark implementation. HTML owns the content,
CSS owns layout, and TypeScript handles only small interactions and the logo.

| Website files | Responsibility |
| --- | --- |
| `index.html`, `play/index.html`, `vite.config.ts` | Homepage, existing game entry and optional image resolution |
| `site/site.css`, `site/site.ts` | Responsive layout, mobile navigation, view selection and gallery dialog |
| `site/block.svg`, `site/meadow.svg`, `site/flecks.svg`, `site/spark.svg` | Brand mark, terrain edge and paper accents |
| `site/grove.svg`, `site/wings.svg`, `site/build.svg` | Three hand-drawn feature illustrations |
| `screenshots/*.png`, `scripts/images.ts` | Original captures and WebP generation |
| `scripts/capture.ts`, `scripts/review.ts` | Capture the game at its new route and review the built site |
| `package.json`, `bun.lock`, `.gitignore` | Commands, locally served fonts and ignored review/build outputs |

### Images and visual review

Source PNGs live in **`screenshots/`**, not `public/`. The hero opens on
`in-game.png`; the gallery also uses `main-menu.png`, `overlook.png` and
`riverbank.png`. The latter two were taken in flight over the mill and near
the water using the running game. Use **P** in those locations to replace
them. `bun run screenshots` regenerates just the first two images.

Restart `bun run dev` or rebuild after changing the PNGs. Both commands
generate WebP copies in ignored `site/optimized/` using Bun's image encoder.
If no derivative is available, the site can use the original PNG. Each
missing source yields a labeled gallery slot; absent views are skipped by
the hero and enlargement controls. The build also works without the folder.

```bash
bun run build
bun run review
```

`review` starts a local production preview, captures full pages in
`site-review/1440.png` and `site-review/390.png`, checks horizontal overflow,
exercises the gallery, follows Play through game initialization, then shuts
down. See [browser setup](#capture-real-screenshots) for Chrome selection.

**Performance:** the measured homepage scripts total about 5.6 kB minified
(2.4 kB gzip), including the shared wordmark helper. The first WebP is about
288 kB. The hero has high fetch priority, gallery images use native lazy
loading, and image dimensions and aspect ratios reserve space. Three.js and
the game loop load only on `/play/`. The large-chunk advisory applies there.

**Accessibility:** headings and landmarks, a skip link, keyboard-operable
buttons, visible focus rings, native disclosures, alternative text for game
views and empty alt text for decorative art. The gallery dialog supports
left/right arrows and Escape. Views change on request, never on a timer.
Smooth scrolling and button transitions respect reduced-motion preferences.

### Website verification checklist

- [x] Local setup, dev server, type check/tests, production build and preview
- [x] Tooling and trade-offs documented; no app framework or WebGL dependency on the homepage
- [x] Hero, game pitch, features, screenshot showcase and control reference
- [x] Technical highlights, development status, Play CTA section and footer
- [x] Responsive layouts reviewed from 320 to 1440 pixels wide
- [x] Semantic HTML, accessible links/buttons, image alternatives, dark text on paper and shaded image overlays for contrast
- [x] Real game screenshots, labeled missing slots and a separate build/review without the screenshot folder
- [x] Live Play destination and functional gallery, navigation and technical disclosures

**Self-critique:** the screenshots connect the guide to the game, but all
four show the same bend. A player-built structure and a cave interior would
better demonstrate the range of play. The website adapts to phone screens;
Play still requires desktop input. Verification used Chrome and emulated
viewport widths, not a physical mobile device, screen reader or formal
accessibility audit. Those are useful follow-ups, along with smaller
mobile-specific image crops.

## Controls

| Input | Action |
| --- | --- |
| Mouse | Look around |
| W A S D | Move relative to the camera |
| Space | Jump, swim up, or ascend in flight |
| F | Toggle walking / flying; see the top-left indicator |
| Shift | Descend in flight |
| 1–9 or mouse wheel | Select a hotbar block |
| Left / right click | Break the outlined block / place on the targeted face |
| Esc | Pause and unlock the mouse, or go back from a panel |
| P | Download the current game view with HUD |

Look down at the ridge to try building. Reach is seven blocks. The bottom
layer is protected; you can't place through your body. Select **9** to target
water itself; otherwise the ray passes through to the riverbed. In **Settings**,
view distance changes the streamed radius (3–10 chunks); sensitivity scales
mouse movement (20–200%). Both apply immediately. Menu buttons and labeled
sliders support keyboard focus, Tab, Enter and arrow keys as appropriate.

## Capture real screenshots

```bash
bun run screenshots
```

This starts its own loopback Vite server, launches headless Chromium via
Playwright, waits for generated meshes and fonts, captures the viewport,
clicks **Play**, captures the playable HUD view and shuts down. It overwrites:

- [screenshots/main-menu.png](screenshots/main-menu.png) — title and menu over the live valley
- [screenshots/in-game.png](screenshots/in-game.png) — spawn, terrain, crosshair and hotbar

The included 1600×900 PNGs came from this command. The script checks
`CHROME_PATH`, then `google-chrome` and `chromium` on PATH, then Playwright's
browser. If none is installed, run `bunx playwright install chromium` once
or set `CHROME_PATH` to a local Chrome executable. A software WebGL renderer
may take longer to warm up. Animation timing can change the water, clouds and
sail angle between runs.

For a manual capture, reload at the default distance, wait for generation,
use the browser's **Capture screenshot** viewport command on the menu and
save as `screenshots/main-menu.png`. Click **Play** and press **P** before
moving. Move the downloaded `in-game.png` into `screenshots/`. P composites the
rendered WebGL frame and HUD; the browser chooses the download location.

## Engineering decisions and implementation

The goal was one convincing valley with responsive tools. The implementation
sequence was terrain and meshes → movement and editing → UI → real browser
captures and checks.

- **Bun + Vite + strict TypeScript** keep installs, local iteration, asset
  bundling, production output and checks simple. Type checking is independent
  of the fast development build. The only UI state is a few screens, so native
  HTML controls and a canvas HUD avoid a framework and its extra state layer.
- **Three.js** provides the camera, GPU buffers, frustum culling, instancing
  and shader plumbing. Raw WebGL would require maintaining those details;
  a full game engine, physics engine or entity framework would add systems
  this grid-based game doesn't need. The trade-off is a single initial JS
  bundle of about 565 kB minified (144 kB gzip), above Vite's 500 kB advisory.
  The renderer is needed even on the menu, so deferring it would delay the
  first view. Playwright is a development dependency only.
- **Art direction:** a hand-pixeled wordmark and icons, locally bundled Pixelify
  Sans and IBM Plex Mono, generated texture atlas, directional shading, corner
  occlusion, atmospheric haze, moving clouds and water glints. No external
  game assets, network texture downloads or pre-rendered backgrounds.

| Files | Responsibility |
| --- | --- |
| `package.json`, `bun.lock`, `tsconfig.json` | Scripts, locked dependencies, strict checking |
| `play/index.html`, `index.ts`, `src/style.css` | App shell, menus, input, pointer lock and frame loop |
| `src/art.ts`, `public/sprout.svg`, `src/hud.ts` | Logo, icons, hotbar, crosshair and P capture |
| `src/blocks.ts`, `src/terrain.ts`, `src/world.ts` | Block rules, generation, chunk cache and edit journal |
| `src/mesh.ts`, `src/textures.ts`, `src/shaders.ts` | Face culling, lighting, atlas, sky and water |
| `src/renderer.ts`, `src/scenery.ts` | Streaming, GPU resource lifetime, clouds and windmill sails |
| `src/player.ts` | Collision, gravity, flight, grid ray traversal and edits |
| `tests/sandbox.test.ts`, `scripts/capture.ts` | Simulation tests and browser captures |
| `README.md`, `screenshots/*.png` | Operating notes and captured output |

### World and performance

Seed **427** feeds coordinate hashes and layered value noise. Generation combines
rolling terrain with a winding river, carved tunnels, beaches, groves and snowy
peaks. The starting bend, mountain group, meadow and mill location are shaped
deliberately. Outlying tree roots are considered during generation so chunks
can be built in any order.

Each 16×16×80 chunk stores byte block IDs and a height cache. One indexed mesh
per chunk batches exposed faces and crossed plant cards. A one-block apron
handles faces and corner lighting at seams. Shadows use short height samples
rather than per-frame shadow maps. Edits rebuild affected meshes including
neighboring face and lighting dependencies. Unloaded geometry is disposed;
the in-memory edit journal replays when a chunk returns.

The renderer queues nearer chunks first, limits generation work between
frames, caps WebGL pixel ratio at 1.75 and skips unchanged paused frames.
Lower view distance on slower systems. The work budget is approximate: a
single mesh build or an edit can still take a long frame. No fixed frame-rate
claim is implied by the screenshot run.

## Verification checklist

Checked locally with Bun and desktop Chrome, including the production preview:

- [x] `bun install`, `bun run dev`, `bun run check`, `bun run build`, `bun run preview`
- [x] Bun package management and script runner; stack and trade-offs explained above
- [x] Main menu, controls, pause, resume, return to menu, view distance and sensitivity sliders
- [x] Playable HUD, crosshair, flight state, hotbar, number and wheel selection
- [x] Procedural terrain, chunk streaming, editable data, face culling and seam updates
- [x] Gravity, jumping, collision, creative flight and pointer-lock mouse look
- [x] Block breaking and placement, including rejection inside the player
- [x] Sky and clouds, terrain variation, hills, mountains, trees, shoreline, water and carved pockets
- [x] Controls and screenshot workflow documented; `bun run screenshots` captured both named PNGs
- [x] P downloaded a rendered game frame with HUD; both supplied images are real viewport captures
- [x] Gameplay uses live simulation and editable block data throughout, with no placeholder gameplay screens

The four automated tests cover cross-chunk occlusion and edit replay, negative
grid traversal and reach, jumping/landing and placement constraints, and flight
with wall collision and return to gravity. To repeat the browser checks, change
both sliders, play, look down, break and replace a block, fly across a chunk
boundary, pause, resume, press P, then return to the menu.

## Limits and next improvements

The strongest part is the composed spawn and the short build/explore loop.
The rest of the world has less authored detail and caves can be small or
isolated. Water is a shaded block with simple swimming, without flow simulation.
The mill is solid and its rotating sails are decorative, without collision.
Input is desktop-first; there are no touch controls. The HUD is visual, while
the menu uses native controls. Edits and settings don't persist across reloads.
The next priorities would be local saves of the edit journal and profiling
on low-end GPUs before moving chunk generation to a worker.
