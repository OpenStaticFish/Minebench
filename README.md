# LUMENVALE

**A pocket-sized voxel world, yours to reshape.**

LUMENVALE is an original browser-based WebGL voxel sandbox prototype: a golden-hour alpine valley you can walk, jump, fly through, and reshape block by block. It is a playable creative-mode slice, not a marketing site and not a Minecraft clone: all names, art, textures, sounds and UI are original to this project.

![LUMENVALE main menu](screenshots/main-menu.png)
![LUMENVALE in-game view](screenshots/in-game.png)

The two screenshots above are real 1440×900 captures from the running game, produced by `bun run screenshot` (see [Screenshots](#9-screenshots)).

---

## 1. Product interpretation

The brief asks for a compact but convincing creative voxel sandbox that feels like a real indie game prototype rather than a cube demo. I interpreted that as:

- **A strong first ten seconds.** Open to a composed title screen over a live procedural valley, press *Enter World*, and land on a high summit looking across forest, a bay, and a distant shore with the low sun in frame.
- **A world that feels built, not scattered.** Deterministic noise-driven continents, rolling hills, a ridged mountain range, a warm bay, beaches, dunes, two forest types, flowers/ferns, snow caps, and carved caves — all from one fixed seed (`LUMEN-2026`, numeric seed `2026`).
- **Editing that respects the world.** Block changes update chunk meshes (including border neighbours), are stored separately from generated chunk data so they survive chunk unloading, and cannot place blocks inside the player.
- **Creative-mode movement that feels good.** Snappy AABB collision, gravity and jumping, swimming, a separate creative flight mode, pointer-lock mouse look, and a hotbar of eight block types.
- **A UI with a point of view.** Deep ink/teal panels, cream type, mint and amber accents, locally bundled fonts, and a consistent HUD/pause/dialog system — original identity, no voxel-game trademarks.
- **Screenshots as a first-class feature.** A one-command capture script plus an in-game `P` shortcut.

---

## 2. Tooling choice and why

| Layer | Choice | Why |
| --- | --- | --- |
| Runtime / package manager / scripts | **Bun 1.4.2** | Required by the brief. `bun install`, `bun run …`, built-in `bun test`, and TypeScript execution with zero extra configuration. |
| Build tool | **Vite 8.4.4** | Instant dev server, static production build with hashed assets, native TypeScript/ESM handling, and a tiny config. Also used in-process by the screenshot script. |
| Language | **TypeScript 7.0.2 (strict)** | The world model, noise math, meshing and physics are easy to get subtly wrong; strict types plus `noUncheckedIndexedAccess` catch most of that before runtime. |
| Rendering | **Three.js 0.187** | WebGL2 renderer, cameras, materials, fog, instancing, tone mapping and buffer-geometry management without writing hundreds of lines of GL/WebGL boilerplate. Still leaves the voxel-specific parts (greedy-ish face culling, AO, chunk meshing, DDA raycast, physics) to purpose-built code. |
| UI | **Vanilla TypeScript + DOM/CSS** | The UI is three screens (menu, HUD, pause) and two native `<dialog>`s. A component framework would add bundle weight and state plumbing for no benefit; the game loop already owns the state. |
| Tests | **`bun test`** | Built in, fast, no extra dependencies. Tests target pure logic (terrain, world edits, raycast, mesher, physics, settings, spawn). |
| Screenshot automation | **`playwright-core` + installed Chrome** | Drives a real browser session with no bundled 150 MB browser download. Falls back cleanly via `CHROME_PATH`. |
| Fonts / art / audio | **Bundled OFL fonts, procedural canvas textures, Web Audio synthesis** | No network requests, no copyrighted assets, deterministic visuals. |

### Why not the alternatives?

- **Raw WebGL** would mean hand-rolling matrix math, shader plumbing, lighting, tone mapping, geometry buffers and context-loss handling. That is a lot of surface area before the first voxel appears, and Three.js already solves it well.
- **Babylon.js / PlayCanvas / a full game engine** bring editors, physics engines, asset pipelines and large runtimes this prototype does not need. Three.js is the smaller dependency for the same result.
- **React / Svelte** would help if the UI were large and data-heavy. Here the UI is a handful of panels; the render loop mutates the DOM directly at a low frequency, and the hot path (chunks, meshing, particles) is plain TypeScript either way.
- **A 2D engine (Phaser) or CSS 3D** cannot deliver first-person chunked voxel rendering with custom water shaders.
- **A physics library** is unnecessary for one AABB against a voxel grid; the custom collision + DDA code is ~300 lines, deterministic and testable without a browser.
- **Vitest/Jest/Playwright Test** would duplicate what `bun test` and a single 175-line capture script already do.

### Is it overkill or too limited?

It is **not overkill**: there is no backend, no global state library, no CSS framework, no component framework, no physics dependency and only one runtime dependency (`three`); the whole JS bundle is 158 kB gzipped. It is **not too limited**: the voxel-specific systems are real and modular, the renderer supports custom shaders and instancing, and the build is a plain static site that can be hosted anywhere.

---

## 3. Trade-offs and assumptions

- **One deterministic seed, no seed UI.** The brief prioritises a strong composed starting view over world-management UI. `DEFAULT_SEED = 2026` is fixed and documented; the generator accepts any seed, and `findScenicSpawn` scores viewpoints deterministically.
- **Edits are in-memory only.** They survive chunk unload/pruning and quit-to-menu/re-enter, but not a full page reload. Persistent saves would be the first post-prototype feature.
- **Water is visual, not physical.** It is one translucent plane-like volume rendered with a custom world-space shader (smooth swells, sun lane, horizon tint, fog). There is no flow simulation or water-block collision; the player can swim/wade through it, and build rays skip water.
- **Golden-hour lighting is fixed.** No day/night cycle; the low sun, warm fog and long light are part of the identity and the screenshot composition.
- **Noise caves rather than explicit cave entrances.** Caves are carved by intersecting 3D noise tunnels plus shallow hilltop pockets. Many are visible as holes/pockets on slopes; entrances are wherever the field meets the surface, not hand-placed set pieces.
- **Creative mode only.** Breaking is instant, blocks are infinite in the hotbar, and there is no health, hunger, inventory management or crafting.
- **Desktop keyboard + mouse only.** Pointer lock is the primary look control; if pointer lock is unavailable the HUD explains that you can click the view to capture the mouse, and pointer-lock errors fall back to direct clicks for editing.
- **Headless screenshots use software WebGL** (Chrome SwiftShader) in CI-like environments. Geometry counts are real, frame times are not representative of a GPU laptop.
- **No external assets or network calls at runtime.** Fonts are stored in `src/assets/fonts/`, textures are painted to canvases at boot, and sound is synthesized.

---

## 4. Implementation plan (as built)

1. **Foundations** — constants, seeded hash/noise utilities, block registry, settings model.
2. **World** — deterministic column field → biomes and surface materials → 16×96×16 chunk arrays with caves, water, trees, plants; separate edit map; DDA raycast and AABB helper.
3. **Meshing** — one merged geometry per chunk per layer (opaque, cutout plants, water); face culling against opaque neighbours; baked ambient occlusion and directional face shading in vertex colours; atlas UVs; an extra rebuild for border neighbours on edits.
4. **Rendering** — `GameEngine` owns the Three.js scene, chunk streaming with a per-frame time budget and pruning, selection highlight, block-break particles, custom sky dome with sun glow, lights, instanced clouds, and the water shader. Fog and far plane follow the view distance.
5. **Simulation** — `Player` with AABB voxel collision, gravity/jump, sprint, swimming and creative flight; `InputController` centralises keyboard, mouse buttons, wheel, pointer lock and double-tap Space.
6. **Spawn selection** — `findScenicSpawn` evaluates highland candidates against the real voxel data, rejecting tree cover, blocked sight lines and cluttered foregrounds, and scoring water, forest canopy, elevation and sun placement.
7. **Game shell** — `main.ts` state machine (menu → loading → playing ↔ paused), break/place rules, held-repeat, hotbar, flight toggle, screenshot download, debug API; `ui.ts` renders the menu, HUD, pause stats, hotbar and dialogs; `settings.ts` validates and persists settings to `localStorage`.
8. **Verification** — unit tests for the deterministic systems, a production build, real-browser screenshot capture and an end-to-end interaction smoke run in headless Chrome.

---

## 5. Project structure

```text
index.html                     App shell: canvas, menu, HUD, pause panel, Help/Settings dialogs
src/
  main.ts                      Game shell + state machine + debug API (window.__lumenvale)
  styles.css                   Visual system: palette, layout, responsive + reduced-motion styles
  ui.ts                        DOM UI controller (menu, HUD, hotbar, pause, dialogs, toasts, loading)
  settings.ts                  Settings type, sanitisation, localStorage load/save
  vite-env.d.ts                Vite client types
  assets/fonts/                Locally bundled Bricolage Grotesque, DM Sans, JetBrains Mono (latin)
  game/
    constants.ts               World/player constants, seed, settings defaults, shared sun azimuth
    noise.ts                   Seeded integer hashes + gradient noise, fBm, ridged noise, smoothstep
    blocks.ts                  Block ids, metadata, hotbar list, face tile mapping, classification
    terrain.ts                 Column/biome field, caves, trees, plants, chunk block generation
    world.ts                   Chunk cache, block get/set, edit overlay, pruning, highestSolid
    spawn.ts                   Deterministic scenic viewpoint picker (validated against voxel data)
    raycast.ts                 Amanatides–Woo voxel DDA + block/AABB intersection
    mesher.ts                  Visible-face chunk meshing, baked AO, plants, water surfaces
    textures.ts                Procedural pixel-art atlas + hotbar icons + favicon-style art
    sky.ts                     Sky dome shader, sun glow, lights, fog, instanced voxel clouds
    engine.ts                  Renderer, chunk streaming/rebuild/pruning, water shader, particles
    player.ts                  First-person physics body (collision, gravity, swimming, flight)
    input.ts                   Keyboard/mouse/wheel/pointer-lock input controller
    audio.ts                   Synthesised Web Audio UI/block feedback
scripts/
  dev-all.ts                   `bun run dev`: starts the game + website dev servers together with prefixed logs and clean Ctrl+C shutdown
  screenshot.ts                Real-browser capture workflow for screenshots/main-menu.png and in-game.png
tests/
  terrain.test.ts              Determinism, biomes, water fill, caves, trees, treeline, snow/sunstone
  world.test.ts                Edit persistence across unload/prune, bounds, negative coords, keys
  mesher.test.ts               Face counts, shared-face culling, buried-block exposure, geometry streams
  raycast.test.ts              DDA hits/normals/distances, water/plant skipping, AABB placement rule
  player.test.ts               Gravity/landing, jump, walls, flight, swimming, look conventions
  settings.test.ts             Clamping, invalid values, persistence, storage failure fallback
  spawn.test.ts                Determinism, highlands spawn, clear feet/head cells, clear sight line
public/favicon.svg             Original isometric block favicon
screenshots/main-menu.png      Captured from the running game (1440×900)
screenshots/in-game.png        Captured from the running game (1440×900)
package.json, bun.lock, tsconfig.json, vite.config.ts
```

Modified scaffold files: `package.json` (renamed to `lumenvale`, new scripts/deps), `tsconfig.json` (strict + tests/scripts), `bun.lock`, and the default template `index.ts` was replaced by the app in `src/`.

---

## 6. Setup and run

**Prerequisites:** [Bun](https://bun.com) 1.3+ (verified on 1.4.2) and a modern desktop browser with WebGL2. Chrome/Chromium is only required for the automated screenshot command.

```bash
bun install        # install dependencies from bun.lock
bun run dev        # start BOTH dev servers: game + marketing website (Ctrl+C stops both)
bun run dev:game   # game dev server only (http://127.0.0.1:5173)
bun run dev:site   # website dev server only (http://127.0.0.1:5174)
bun run build      # typecheck + production build into dist/
bun run preview    # serve dist/ at http://127.0.0.1:4173
bun run typecheck  # tsc --noEmit
bun test           # unit tests with bun test
bun run check      # typecheck + tests
bun run screenshot # capture both screenshots with real Chrome
```

**One command for both apps:** `bun run dev` (run from the repo root) launches the game dev server and the marketing-site dev server side by side. Output lines are prefixed with `game │` and `site │`, and each Vite server prints its own Local URL (defaults `http://127.0.0.1:5173` for the game and `http://127.0.0.1:5174` for the site; the game's port shifts automatically if 5173 is already taken). On a fresh clone the orchestrator installs the website's dependencies first if they are missing. Pressing `Ctrl+C` once stops both servers.

The website's **Play the prototype** buttons open the game snapshot bundled at `website/public/play/index.html`; to play the live dev server with hot reload, open the game URL printed next to `game`. After rebuilding the game, run `bun run --cwd website sync-assets` to refresh the bundled snapshot.

Only Bun commands are used; there are no npm/pnpm/yarn steps.

---

## 7. Controls

All of these are also available in the in-game **How to Play** dialog (menu button or `H` on the menu).

| Input | Action |
| --- | --- |
| `W` `A` `S` `D` / arrow keys | Walk or fly horizontally |
| Mouse | Look around (click the view to capture the pointer) |
| `Space` | Jump on foot · swim up in water · rise while flying |
| Double-tap `Space` or `F` | Toggle creative flight on/off (HUD pill changes to **Flying**) |
| `Shift` (or `Ctrl`) | Sprint on foot · descend while flying |
| Left mouse button | Break the highlighted block (hold to keep breaking) |
| Right mouse button | Place the selected hotbar block on the targeted face (hold to repeat) |
| Middle mouse button | Pick the targeted block if it is on the hotbar |
| `1`–`8` | Select hotbar slot |
| Mouse wheel | Cycle hotbar slots |
| `Esc` | Pause / release pointer lock; press again to resume |
| `P` | Save a PNG of the current canvas frame |
| `Enter` (on menu) | Enter World |
| `H` (on menu) | Open How to Play |

**UI details**

- **Hotbar:** Meadow Turf, Loam, Slate Rock, Amber Sand, Bark, Canopy Leaves, Frost Snow, Sunstone.
- **Placement rules:** blocks cannot be placed inside the player's collision box (a toast explains why), outside the buildable height, or inside an occupied non-replaceable cell. Plants pop off when the block beneath them is broken; water and plants are replaceable by placement. Deepstone (bedrock) cannot be broken.
- **Settings:** view distance (3–8 chunks), mouse sensitivity (0.25–2.5), field of view (65–100°), and sound on/off. Changes apply immediately (even while the settings dialog is open / game is paused) and persist in `localStorage` under `lumenvale.settings.v1`. "Reset to defaults" restores 6 chunks / 1.0× / 78° / sound on.
- **Pause:** opening pause releases pointer lock automatically; the pause panel shows live chunk/draw-call/triangle/edit counts and offers Resume, Settings, How to Play, Capture Frame and Exit to Menu. Edits persist across Exit to Menu → Enter World for the session.

---

## 8. World and content

- **Dimensions:** 16×96×16 chunks, sea level 30, fog and far plane derived from view distance. Default view distance is 6 chunks (137 desired chunks around the spawn column).
- **Seed:** `2026` (label `LUMEN-2026`). Every hash/noise lookup is deterministic; chunks are independent of generation order (tree canopies crossing borders are stamped by scanning a margin of tree cells).
- **Biomes:** `meadow` (Lumen Meadow), `woodland` (Glowleaf Woodland), `highlands` (Frostpeak Highlands), `dunes` (Amber Dunes), `shore` (Pearl Shore), `tidewater` (Tidewater). The HUD shows the biome under the player.
- **Terrain features:** continents and basins, rolling hills, ridged mountains up to height ~79, oak-like broadleaf trees and conical highland pines (with an alpine treeline at height 58 so summits stay open), ferns and emberblooms on grass, sandy beaches and underwater sand, water filled to sea level, snow caps above the snowline, and noise-carved tunnels plus shallow hilltop pockets.
- **Blocks:** air, Meadow Turf (grass), Loam (dirt), Slate Rock (stone), Amber Sand, Bark (wood), Canopy Leaves, Pine Needles, Tidewater (water), Frost Snow, Deepstone (unbreakable bedrock), Sunstone (rare deep crystal), Fern Tuft, Emberbloom.
- **Spawn:** `findScenicSpawn(2026)` selects the bare Frostpeak Highlands summit at block `(78, -38)`, standing height 61, facing west across the bay (yaw ≈ 90°, pitch ≈ −7.4°). Candidates are scored for water in view, forest canopy, flanking trees, elevation and sun placement, then rejected if the feet/head cells are not air or the centre sight line hits terrain within 56 blocks.
- **Sky and atmosphere:** procedural sky dome with zenith/mid/horizon palette and low sun glow, hemisphere + directional sunlight, warm fog, tone-mapped rendering, and instanced blocky cream clouds that avoid the sun's azimuth window. Water is a custom shader with layered swells, distance-faded ripples, horizon reflection, a subtle sun lane and matching fog.

---

## 9. Screenshots

### Automated capture (recommended)

```bash
bun run screenshot
```

What it does (`scripts/screenshot.ts`):

1. Starts an in-process Vite dev server on an ephemeral `127.0.0.1` port.
2. Finds Chrome/Chromium via `CHROME_PATH`, then `google-chrome`, `google-chrome-stable`, `chromium`, `chromium-browser`, common system paths, or the macOS Chrome path.
3. Launches headless Chrome at **1440×900** with software WebGL flags (`--use-angle=swiftshader`, `--enable-unsafe-swiftshader`, …) so it also works on GPU-less machines.
4. Waits for terrain streaming to finish (`body[data-ready="1"]`), fonts, and a settle delay, then writes `screenshots/main-menu.png`.
5. Clicks the real **Enter World** button, waits for the playing state and complete chunk streaming, confirms no stray click edited the world, then writes `screenshots/in-game.png`.
6. Fails if the browser logged console/page errors or the in-game state is unhealthy.

Use a specific browser if auto-discovery fails:

```bash
CHROME_PATH=/path/to/chrome bun run screenshot
```

The script prints the live menu/in-game debug state so you can see what was captured.

### In-game shortcut

Press `P` (or use **Capture** in the HUD / **Capture Frame** in the pause menu) while in the game. The current rendered frame is encoded to PNG and downloaded by the browser as:

```text
lumenvale-frame-YYYY-MM-DD_HH-MM-SS.png
```

To use it as a deliverable screenshot, move/rename the download to `screenshots/main-menu.png` or `screenshots/in-game.png` (browsers cannot write directly into the project folder).

### Manual capture

1. `bun run dev` (starts both dev servers) and open the game URL printed next to `game` — `http://127.0.0.1:5173` by default, or the next free port if 5173 is taken.
2. For the menu shot, wait for loading to finish and capture the 1440×900 viewport.
3. Click **Enter World** (or press `Enter`), wait for loading to finish, and capture again without moving the mouse. That default pose is the `in-game.png` composition.

Both files currently in `screenshots/` were produced by `bun run screenshot` on 2026-12-15 in this environment.

---

## 10. Performance notes

- **Chunk geometry**: one merged `BufferGeometry` per chunk per layer (opaque, cutout, water) → at most three draw calls per chunk, typically fewer (no cutout/water in many chunks). No per-block meshes.
- **Visible-face culling**: opaque faces are emitted only when the neighbouring cell is not opaque; buried terrain generates zero triangles. Water faces skip adjacent water/opaque cells; plants are two crossed quads each.
- **Baked lighting**: directional face shade and 4-level ambient occlusion (with diagonal flipping to reduce banding) are baked into vertex colours. No per-pixel shadows or post-processing stack.
- **Streaming**: chunks are requested within a circular radius around the player/menu focus, nearest first, with a per-frame build budget (4.5 ms during play, 10 ms during loading). Meshes and cached chunk arrays are pruned with hysteresis margins (`radius + 0.8` for meshes, `radius + 2.2` for chunk data) so walking back and forth does not rebuild immediately.
- **Edits rebuild only what changed**: the edited chunk plus any edge-adjacent neighbour chunk is disposed and remeshed; old geometries are disposed to avoid GPU leaks.
- **Rendering**: shared `MeshLambertMaterial` for all opaque chunks, one alpha-tested material for plants, one water `ShaderMaterial`, instanced clouds in a single draw call, a pooled particle geometry for break effects, antialiasing on, pixel ratio capped at 2.
- **Measured in this environment (headless Chrome, SwiftShader software WebGL, 1440×900, default settings):**

  | State | Rendered chunks | Draw calls | Triangles | Loaded chunk arrays |
  | --- | --- | --- | --- | --- |
  | Main menu (view distance 6) | 137 | 105 | 140,526 | 193 |
  | In-game at spawn (view distance 6) | 141 | 135 | 181,824 | 200 |
  | Pause after 2 edits, view distance 5 | 65 | 66 | 103,300 | 112 |

  Software rendering is slow per pixel, so frame rate here is not representative of a GPU laptop; the geometry and draw-call counts are. On a real GPU the scene is light (roughly 100–150 draw calls, ~100–200k triangles at default view distance).
- **Bundle**: `dist/` is about 610 kB JS (158 kB gzip) + 29 kB CSS (7 kB gzip) + three local WOFF2 font files (~172 kB total). Three.js accounts for most of the JS; no code splitting is used because the whole game is one interactive surface.
- **Trade-off:** `preserveDrawingBuffer: true` is enabled so the screenshot shortcut can read the canvas reliably; this has a small memory/performance cost.

---

## 11. Verification checklist

Everything below was actually run in this environment on 2026-12-15 (Linux, Bun 1.4.2, TypeScript 7.0.2, Vite 8.4.4, Three.js 0.187.0, Chrome 159 headless).

| Check | Result | Evidence |
| --- | --- | --- |
| `bun install` works | ✅ | `Checked 32 installs across 77 packages (no changes)` |
| `bun run typecheck` works | ✅ | `tsc --noEmit` exits 0; also clean with `--noUnusedLocals --noUnusedParameters` added |
| `bun run check` works | ✅ | typecheck + `46 pass, 0 fail` for the game's 7 test files (running `bun run check` at the repo root now reports `87 pass, 0 fail` across 9 files because Bun also discovers the companion website's 41 tests in `website/tests`) |
| `bun run build` works | ✅ | `23 modules transformed`, built in ~194 ms, output in `dist/` |
| `bun run dev` works (game + website together) | ✅ | Root `bun run dev` started both dev servers with prefixed logs: game HTTP 200 (`LUMENVALE — Creative Voxel Sandbox`, `/src/main.ts` 200) and website HTTP 200 (`LUMENVALE — A pocket-sized voxel sandbox`, `/src/main.ts` 200, `/play/index.html` 200); game bound port 5176 here because 5173/5175 are held by the T3 harness and the site took 5174, and each printed its actual Local URL; terminating the orchestrator stopped both Vite processes with no leftovers. `bun run dev:site` was also verified standalone on 5174 |
| `bun run preview` works | ✅ | HTTP 200 for `index.html`, hashed JS and CSS; headless Chrome loaded the built app, entered the world (`state: playing`, spawn `(78, 61.0, -38)`) with zero console errors |
| `bun run screenshot` works | ✅ | Captured both `screenshots/*.png`; states printed above; zero browser errors |
| Bun used as package manager and script runner | ✅ | `package.json` scripts + `bun.lock`; no npm/pnpm/yarn scripts |
| Main menu with title, Play, Help, Settings | ✅ | Visible in `screenshots/main-menu.png`; dialogs exercised in smoke run |
| In-game HUD (crosshair, hotbar, mode/biome/coords pills, Capture/Pause buttons) | ✅ | Visible in `screenshots/in-game.png` |
| Procedural deterministic terrain | ✅ | `tests/terrain.test.ts`: determinism, different seeds differ, six biomes, water, caves, trees, plants, snow, sunstone |
| Chunk-based loading and organization | ✅ | 16×96×16 chunks; streaming, progress and pruning in `engine.ts`/`world.ts`; `tests/world.test.ts` |
| Block data supports edits; mesh updates | ✅ | `tests/world.test.ts`, `tests/mesher.test.ts`; real left/right clicks in browser smoke run (edits 0 → 2) |
| Visible-face culling / efficient meshing | ✅ | `tests/mesher.test.ts`: lone block = 6 faces, adjacent pair adds net 4 faces, buried block removed exposes 6 faces |
| Gravity, jumping, collision | ✅ | `tests/player.test.ts` + browser smoke (lands on ground, W walks, stays grounded) |
| Creative flight | ✅ | `tests/player.test.ts` + browser smoke (double-tap Space/F toggles, Space rises, HUD shows FLYING) |
| Mouse-look with pointer lock | ✅ | Input controller + debug state showed `pointerLocked: true` in headless Chrome; pointer lock release pauses |
| Block breaking and placement | ✅ | Raycast tests + real mouse clicks in browser smoke; water skipped by build ray |
| Placement inside player prevented | ✅ | `blockIntersectsAabb` test + browser smoke: right-click at feet denied, edits unchanged, toast `Too close — that spot is inside you` |
| Hotbar selection (keys + wheel) | ✅ | Browser smoke: Digit4 → Amber Sand, wheel → slot 5, Digit2 → Loam |
| Pause / resume / quit to menu | ✅ | Browser smoke: Esc pauses, Resume resumes and re-locks pointer, Exit to Menu returns to menu, Enter re-enters; edits persist (2) |
| Settings apply immediately and persist | ✅ | Browser smoke: view distance/sensitivity/FOV/sound changed live, stored under `lumenvale.settings.v1`, reset restores defaults, paused view-distance change applied |
| View distance and mouse sensitivity controls | ✅ | Settings dialog sliders; model tests in `tests/settings.test.ts` |
| Clouds / sky treatment | ✅ | Sky dome shader, sun, lit instanced clouds in `sky.ts`; visible in both screenshots |
| Terrain variation: trees, hills/mountains, water, caves, beaches | ✅ | Biomes + features generated and covered by tests; visible in `in-game.png`; snow only appears in the eastern mountains (chunk ~(7, 0)) |
| Controls documented in UI and README | ✅ | Help dialog in `index.html`; [Controls](#7-controls) above |
| `screenshots/main-menu.png` captured from the actual game | ✅ | `bun run screenshot`; menu state rendered 137 chunks at capture time |
| `screenshots/in-game.png` captured from the actual game | ✅ | `bun run screenshot`; playing state at spawn, 141 rendered chunks, 0 edits at capture time |
| No fake screenshots or placeholder systems | ✅ | Both images come from the live WebGL canvas + DOM; no mock data paths exist |

**Browser interaction smoke run:** during development I ran a temporary Playwright script (not committed, since `playwright-core` is only a dev dependency for screenshots) against the dev server with real clicks, keystrokes and wheel events. All **39 checks passed** with zero console errors, covering settings/reset/persistence, Help, Enter World, spawn, hotbar, break/place, self-placement denial, double-tap-Space flight, F toggle, walking, `P` download in play and pause, Escape pause, settings from pause, Resume, Exit to Menu, Enter-to-start and edit persistence. The temp script was deleted before delivery; the shipped `scripts/screenshot.ts` is the permanent browser check.

---

## 12. Limitations and suggested next improvements

**Limitations (honest status)**

- **No persistent saves.** Edits live in memory for the session; reloading the page regenerates the untouched world. No save/load UI or world seed input.
- **Desktop-only.** No touch, gamepad, or on-screen movement controls; small windows scale the layouts down but there is no mobile control scheme.
- **No survival systems.** No health, mobs, crafting, inventory counts, tools or block hardness; breaking is instant creative-mode breaking.
- **Water is not simulated.** No flow, swimming physics beyond buoyancy, drowning, or underwater fog beyond the CSS tint; water is visually a shader surface.
- **Caves are noise-driven.** Many are enclosed or narrow and may be hard to find; there are no cave-specific features, lighting, or ores besides Sunstone flecks.
- **Fixed lighting/time of day.** No day/night cycle or weather.
- **HUD Pause button requires an unlocked pointer.** While the mouse is captured, pointer events belong to the game view; press `Esc` to release and pause (the button is clickable when pointer lock is unavailable). This is standard for pointer-lock games but worth knowing.
- **View distance is the only quality knob.** No render-scale, shadow, or particle-quality settings.
- **Terrain is finite vertically** (96 blocks) and horizontally unbounded; there is no world border or chunk-generation thread-off (generation runs on the main thread inside the time-sliced streaming budget, which can cause tiny hitches when crossing chunk borders on slow machines).
- **Screenshots in headless mode use software rendering** and are slower than real GPU playback.

**Next improvements, in rough priority order**

1. Persist world edits + seed in IndexedDB/localStorage (or export/import), plus a "new world with seed" menu option.
2. Web Worker terrain/mesh generation and greedy meshing to cut vertex counts and remove main-thread hitches.
3. More content: slabs/stairs/glass, biomes with unique features, cave decoration and lighting, ambient particles, and a subtle day/night cycle with matching sky palettes.
4. Quality-of-life: raycast highlight in the world, key rebinding/invert-Y toggle, touch controls, and a proper pointer-lock fallback mode (drag-to-look).
5. Visual regression checks for the two screenshot compositions (size/hash heuristics) in CI.
6. Optional ambient audio bed and expanded synthesized SFX (the current Web Audio cues are intentionally minimal).

---

## 13. Honest self-critique

**What works well**

- The world feels authored rather than random: the fixed golden-hour seed, the scored highland spawn, the warm fog/sun palette and the cream voxel clouds give both screenshots a recognisable identity.
- The engineering core is clean and testable. Terrain, edits, meshing, raycasting, physics and settings are separate modules with 46 focused tests; the mesher tests verify exact face deltas rather than smoke-only assertions.
- The gameplay loop is real and was exercised in a browser: moving, flying, breaking, placing, self-placement rejection, hotbar keys/wheel, pausing, settings, quit/re-enter and `P` downloads all work end-to-end.
- Setup is simple: one runtime dependency, one dev-time screenshot dependency, pure Bun scripts, no environment variables required.

**What is weaker or could be criticised**

- **Visual composition relies on one hero angle.** From the default highland spawn the view is strong, but other directions from the summit are mostly fog-washed terrain and sky; there are no bespoke landmarks or structures to discover, and close-up foliage uses fairly simple pixel patterns.
- **Menu backdrop is hazy.** The elevated menu camera looks into the low sun, which makes the right half of the menu image soft and low-contrast. It suits the golden-hour mood and keeps the UI legible on the left, but a crisper alternative (e.g. the in-game vista as the menu backdrop) would read better in thumbnails.
- **Main-thread meshing.** Streaming is time-sliced, not worker-based, so dragging the view-distance slider from 3 to 8 visibly populates chunks over a second or two and can stutter on slower CPUs. This is acceptable for a prototype but is the main performance ceiling.
- **The UI is pixel-polished but not fully self-tested.** Layout, keyboard focus, native dialogs and reduced-motion CSS were written carefully, yet there is no automated accessibility audit or visual regression suite; verification is unit tests + manual/screenshot inspection + one temporary browser smoke run.
- **Some edge cases are lightly covered.** Middle-click block picking, bedrock-break denial, underwater tint, and pointer-lock-denied editing exist in code but were not each individually asserted in the smoke run. Cave exploration/lighting is atmospheric rather than deep.
- **Caves are invisible from spawn.** They satisfy the feature requirement and are verifiable in world data, but a first-time player may not encounter an opening without exploring. Adding surface sinkholes or a known cave entrance near the highlands would sell the feature better.
- **No save persistence** is the most noticeable omission for a "sandbox": a player's builds vanish on refresh. I would implement local save/load before adding more block types.

Overall, I would rather ship this focused, testable, visually cohesive slice than a broader prototype with shallow systems — but the next iteration should add persistence and move meshing off the main thread.

---

## Companion marketing website

A separate static marketing site for LUMENVALE lives in [`website/`](website/README.md). It uses the real captures in `screenshots/`, links its “Play the prototype” buttons to a synced snapshot of this game's production build, and has its own Bun setup, checks and review captures.

From the repo root, **`bun run dev`** brings up both the game dev server and the website dev server together (website at `http://127.0.0.1:5174`, game at the URL printed next to `game`). You can also run them individually:

```bash
bun run dev:site   # website only, from the repo root
bun run dev:game   # game only, from the repo root
cd website && bun run dev   # equivalent to dev:site, from inside website/
```

Website production build, preview and checks:

```bash
cd website
bun install
bun run build      # static site in website/dist/
bun run preview    # http://127.0.0.1:4174
bun run check      # typecheck + site/contrast tests
bun run screenshot # Chrome audit + review captures in website/screenshots/
```

After rebuilding the game here (`bun run build`), run `bun run --cwd website sync-assets` (or `bun run sync-assets` inside `website/`) to refresh its bundled snapshot. See [`website/README.md`](website/README.md) for the full site documentation.

