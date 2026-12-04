/**
 * Game orchestration: owns the renderer, scene, world, player and UI, runs the
 * single frame loop and implements the state machine
 *
 *   menu --play--> playing <--esc--> paused
 *                    |  ^               |
 *                  palette             quit
 *                    +------------------> menu
 *
 * Pointer lock is the authority for "playing": the game only enters play once
 * the browser has captured the mouse and returns to pause when it releases it.
 * In automation mode (`?autostart=1`) the lock is not required, so headless
 * browsers can run and screenshot the real game.
 */
import * as THREE from 'three';
import { Sfx } from '../audio/sfx';
import { Input } from '../core/input';
import { Player, type MovementIntent } from '../player/player';
import { raycast, type RayHit } from '../player/raycast';
import { createAtlas } from '../render/atlas';
import { ChunkRenderer } from '../render/chunkRenderer';
import { Clouds } from '../render/clouds';
import { GameRenderer } from '../render/GameRenderer';
import { BlockIcons } from '../render/icons';
import {
  createChunkMaterial,
  createCloudMaterial,
  createSceneUniforms,
  createWaterMaterial,
  srgb,
  type SceneUniforms,
} from '../render/materials';
import { Selection } from '../render/selection';
import { SKY_HORIZON, Sky } from '../render/sky';
import { UI, type PlayerMode, type ScreenState } from '../ui/UI';
import { downloadCanvasPng, screenshotFilename } from '../util/screenshot';
import { BREAKABLE, Block, DEFAULT_HOTBAR, HOTBAR_SLOTS, SOLID, type BlockId } from '../world/blocks';
import type { Chunk } from '../world/chunk';
import { ChunkMesher } from '../world/mesher';
import { findSpawn, type SpawnPoint } from '../world/spawn';
import { TerrainGenerator } from '../world/terrain';
import { World, parseEdits, serializeEdits } from '../world/world';
import { CHUNK_SIZE, LOOK_SPEED, PLAYER, WORLD_HEIGHT } from './config';
import type { DebugApi, GameStats, PlayerInfo, Pose } from './debug';
import { SettingsStore, type Settings } from './settings';

export interface GameOptions {
  seed: string;
  /** Start without waiting for a click and without requiring pointer lock. */
  autostart: boolean;
  hud: boolean;
  pose: Pose | null;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);
const MAX_PITCH = 1.55;
const HORIZON_FOG = srgb(SKY_HORIZON);
const UNDERWATER_FOG = srgb(0x1f6f9c);
const MENU_ORBIT_RADIUS = 40;
const MENU_ORBIT_HEIGHT = 27;
/** The menu camera looks past the spawn point towards this distance. */
const MENU_LOOK_AHEAD = 70;
const MENU_ORBIT_SPEED = 0.035;
/** Starting angle of the orbit, chosen so the default world opens on its best side. */
const MENU_ORBIT_START = 0.5;
const SPAWN_READY_RADIUS = 2;
const DOUBLE_TAP_MS = 300;

export class Game {
  private readonly renderer: GameRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(75, 1, 0.08, 1500);
  private readonly uniforms: SceneUniforms;
  private readonly sky = new Sky();
  private readonly clouds: Clouds;
  private readonly selection = new Selection();
  private readonly chunkRenderer: ChunkRenderer;
  private readonly mesher = new ChunkMesher();
  private readonly player = new Player();
  private readonly input: Input;
  private readonly ui: UI;
  private readonly sfx = new Sfx();
  private readonly settings = new SettingsStore();
  private readonly reducedMotion: boolean;
  /** Owns the window-level listeners registered by the game itself. */
  private readonly listeners = new AbortController();
  private readonly debugApi: DebugApi;

  private world!: World;
  private terrain!: TerrainGenerator;
  private spawn!: SpawnPoint;
  private seed: string;

  private state: ScreenState = 'menu';
  /** Animation clock; stops while paused so clouds and water freeze. */
  private time = 0;
  private lastFrame = 0;
  private raf = 0;
  private pausedAt = 0;
  private menuAngle = 0;
  private menuCameraY = 0;
  private spawnReady = false;

  private readonly hotbar: BlockId[] = [...DEFAULT_HOTBAR];
  private selectedSlot = 0;
  private hit: RayHit | null = null;
  private breakCooldown = 0;
  private placeCooldown = 0;
  private lastSpaceTap = -Infinity;
  private readonly intent: MovementIntent = { forward: 0, strafe: 0, jump: false, descend: false, sprint: false };

  private hudVisible: boolean;
  private shotRequested = false;
  private saveCountdown = 0;
  private hudTimer = 0;
  private fps = 0;
  private frameMs = 0;
  private fpsFrames = 0;
  private fpsTime = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement, private readonly options: GameOptions) {
    this.seed = options.seed;
    this.hudVisible = options.hud;
    this.reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.renderer = new GameRenderer(canvas);
    const atlas = createAtlas();
    const icons = new BlockIcons(atlas.tiles);
    this.uniforms = createSceneUniforms(atlas.texture);
    this.clouds = new Clouds(createCloudMaterial(this.uniforms));
    this.chunkRenderer = new ChunkRenderer(
      this.scene,
      createChunkMaterial(this.uniforms),
      createWaterMaterial(this.uniforms),
    );
    this.scene.add(this.sky.mesh, this.clouds.mesh, this.selection.group);
    this.camera.rotation.order = 'YXZ';

    this.input = new Input(canvas);
    this.ui = new UI(uiRoot, this.settings, icons, {
      onPlay: () => this.startFromMenu(),
      onResume: () => this.requestPlay(),
      onQuit: () => this.quitToMenu(),
      onResetWorld: () => this.resetWorld(),
      onNewWorld: (seed) => this.newWorld(seed),
      onSettingsChange: (patch) => this.settings.update(patch),
      onSettingsReset: () => this.settings.reset(),
      onScreenshot: () => this.requestScreenshot(),
      onSelectSlot: (index) => this.selectSlot(index),
      onPalettePick: (id) => {
        this.hotbar[this.selectedSlot] = id;
        this.ui.setHotbar(this.hotbar, this.selectedSlot);
        this.sfx.tick();
        this.closePalette();
      },
    });

    this.loadWorld(this.seed);
    this.bindEvents();
    this.applySettings(this.settings.get());
    this.settings.subscribe((settings) => this.applySettings(settings));
    this.resize();

    this.ui.setHotbar(this.hotbar, this.selectedSlot);
    this.ui.setHudVisible(this.hudVisible);
    this.ui.setScreen('menu');
    this.ui.setPlayProgress(0);

    this.debugApi = {
      state: () => this.state,
      menuReady: () => this.state === 'menu' && this.pendingAtCamera() === 0,
      worldReady: () => this.state === 'playing' && this.pendingAtPlayer() === 0,
      stats: () => this.statsSnapshot(),
      setPose: (pose) => this.applyPose(pose),
      player: (): PlayerInfo => {
        const p = this.player;
        return {
          x: p.x,
          y: p.y,
          z: p.z,
          yaw: p.yaw,
          pitch: p.pitch,
          flying: p.flying,
          onGround: p.onGround,
          inWater: p.inWater,
        };
      },
      blockAt: (x, y, z) => this.world.getBlock(x, y, z),
      target: () => (this.hit ? { x: this.hit.x, y: this.hit.y, z: this.hit.z, block: this.hit.block } : null),
    };
    window.loamlight = this.debugApi;

    this.raf = requestAnimationFrame(this.frame);
  }

  // ---- world lifecycle -----------------------------------------------------

  private loadWorld(seed: string): void {
    if (this.world) {
      for (const chunk of this.world.chunks.values()) this.chunkRenderer.dispose(chunk);
    }
    this.seed = seed;
    this.terrain = new TerrainGenerator(seed);
    this.world = new World(this.terrain, parseEdits(this.readStorage(this.editsKey(seed))));
    this.world.onUnload = (chunk) => this.chunkRenderer.dispose(chunk);
    this.spawn = findSpawn(this.terrain);
    this.spawnReady = false;
    this.menuAngle = MENU_ORBIT_START;
    this.menuCameraY = this.spawn.y + MENU_ORBIT_HEIGHT;
    this.ui.setSeed(seed);
  }

  private newWorld(seed: string): void {
    if (this.state !== 'menu') return;
    this.loadWorld(seed || this.seed);
    this.ui.setPlayProgress(0);
    this.ui.toast(`Growing a new world from seed “${this.seed}”.`);
  }

  private resetWorld(): void {
    this.writeStorage(this.editsKey(this.seed), null);
    this.loadWorld(this.seed);
    this.ui.toast('World reset: every edit has been erased.');
  }

  private editsKey(seed: string): string {
    return `loamlight.edits.v1.${seed}`;
  }

  private readStorage(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private writeStorage(key: string, value: string | null): void {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {
      // Storage may be full or disabled; edits still live in memory.
    }
  }

  private saveEdits(): void {
    this.saveCountdown = 0;
    if (!this.world.takeEditsDirty()) return;
    this.writeStorage(this.editsKey(this.seed), serializeEdits(this.world.exportEdits()));
  }

  // ---- events and settings -------------------------------------------------

  private bindEvents(): void {
    const options = { signal: this.listeners.signal };
    window.addEventListener('resize', () => this.resize(), options);
    document.addEventListener(
      'visibilitychange',
      () => {
        if (!document.hidden) return;
        this.saveEdits();
        if (this.state === 'playing') this.pause();
      },
      options,
    );
    window.addEventListener('pagehide', () => this.saveEdits(), options);

    this.input.onKeyDown = (event) => this.handleKey(event);
    this.input.onMouseDown = (button) => {
      if (this.state !== 'playing') return;
      // Middle click picks the targeted block into the current slot.
      if (button === 1 && this.hit) this.pickBlock(this.hit.block);
    };
    this.input.onMouseUp = () => {
      // The next click acts immediately instead of waiting out a repeat timer.
      this.breakCooldown = 0;
      this.placeCooldown = 0;
    };
    this.input.onWheel = (direction) => this.selectSlot(this.selectedSlot + direction);
    this.input.onLockChange = (locked) => {
      if (locked) {
        if (this.state !== 'playing') this.enterPlaying();
      } else if (this.state === 'playing') {
        this.pause();
      }
    };
    this.input.onLockError = () => this.handleLockError();
    this.input.onCanvasClick = () => {
      // Automation mode plays without a lock; a click upgrades it to real mouse look.
      if (this.state === 'playing' && !this.input.locked) this.input.requestLock();
    };
  }

  private applySettings(settings: Settings): void {
    if (this.camera.fov !== settings.fov) {
      this.camera.fov = settings.fov;
      this.camera.updateProjectionMatrix();
    }
    this.sfx.enabled = settings.sound;
    if (!settings.stats) this.ui.setStats(null);
    this.hudTimer = 0;
  }

  private resize(): void {
    const width = Math.max(1, window.innerWidth);
    const height = Math.max(1, window.innerHeight);
    // Cap the pixel ratio: 4K laptops gain little from rendering every device pixel.
    this.renderer.resize(width, height, Math.min(window.devicePixelRatio || 1, 2));
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  // ---- state transitions ---------------------------------------------------

  private startFromMenu(): void {
    if (this.state !== 'menu' || !this.spawnReady) return;
    this.sfx.unlock();
    this.sfx.ui();
    const begin = (): void => {
      this.player.placeAt(this.spawn.x, this.spawn.y, this.spawn.z, this.spawn.yaw, this.spawn.pitch);
      this.player.flying = false;
      if (this.options.pose) this.applyPose(this.options.pose);
      this.ui.fade(false);
      this.requestPlay();
    };
    if (this.options.autostart) {
      begin();
      return;
    }
    // A short fade hides the cut from the orbiting menu camera to the player.
    this.ui.fade(true);
    window.setTimeout(begin, 220);
  }

  /** Enter play, acquiring pointer lock first unless running in automation mode. */
  private requestPlay(): void {
    if (this.options.autostart) this.enterPlaying();
    else this.input.requestLock();
  }

  private enterPlaying(): void {
    this.state = 'playing';
    this.input.reset();
    this.lastSpaceTap = -Infinity;
    this.breakCooldown = 0;
    this.placeCooldown = 0;
    this.ui.setPauseHint(null);
    this.ui.setScreen('playing');
  }

  private pause(hint: string | null = null): void {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.pausedAt = performance.now();
    this.input.reset();
    this.selection.set(null);
    this.ui.setPauseHint(hint);
    this.ui.setScreen('paused');
    this.saveEdits();
  }

  private handleLockError(): void {
    if (this.options.autostart) return;
    const message = 'The browser did not hand over the mouse. Wait a second and click again.';
    if (this.state === 'paused' || this.state === 'palette') {
      this.state = 'paused';
      this.input.reset();
      this.ui.setPauseHint(message);
      this.ui.setScreen('paused');
    } else if (this.state === 'menu') {
      this.ui.toast(message);
    }
  }

  private quitToMenu(): void {
    this.saveEdits();
    this.state = 'menu';
    this.menuAngle = MENU_ORBIT_START;
    this.menuCameraY = this.spawn.y + MENU_ORBIT_HEIGHT;
    this.input.reset();
    this.selection.set(null);
    this.ui.setScreen('menu');
  }

  private openPalette(): void {
    if (this.state !== 'playing') return;
    this.state = 'palette';
    this.input.reset();
    this.selection.set(null);
    this.ui.setScreen('palette');
    this.input.exitLock();
  }

  private closePalette(): void {
    if (this.state !== 'palette') return;
    this.requestPlay();
  }

  private toggleFlight(): void {
    this.player.flying = !this.player.flying;
    this.sfx.toggle();
    this.ui.toast(this.player.flying ? 'Flight on — Space rises, Shift sinks' : 'Flight off');
  }

  private selectSlot(index: number): void {
    if (this.state !== 'playing') return;
    const next = ((index % HOTBAR_SLOTS) + HOTBAR_SLOTS) % HOTBAR_SLOTS;
    if (next === this.selectedSlot) return;
    this.selectedSlot = next;
    this.ui.setHotbar(this.hotbar, this.selectedSlot);
    this.sfx.tick();
  }

  private pickBlock(id: number): void {
    if (id === Block.Air) return;
    this.hotbar[this.selectedSlot] = id as BlockId;
    this.ui.setHotbar(this.hotbar, this.selectedSlot);
    this.sfx.tick();
  }

  private applyPose(pose: Pose): void {
    this.player.placeAt(pose.x, pose.y, pose.z, pose.yaw, pose.pitch);
    // Hover so an elevated camera stays exactly where it was put.
    this.player.flying = true;
  }

  private requestScreenshot(): void {
    this.shotRequested = true;
  }

  // ---- input ---------------------------------------------------------------

  private handleKey(event: KeyboardEvent): void {
    const code = event.code;
    if (code === 'Escape') {
      if (this.ui.closePanel()) return;
      if (this.state === 'palette') this.closePalette();
      else if (this.state === 'paused') {
        // Some browsers deliver the Esc keypress that released the mouse; ignore
        // it so one press does not pause and immediately resume.
        if (performance.now() - this.pausedAt > 250) this.requestPlay();
      } else if (this.state === 'playing') {
        // Browsers release the pointer lock on Esc by themselves; doing it
        // explicitly as well covers embedded frames and automation, where the
        // key press reaches the page but the browser does not act on it.
        if (this.input.locked) this.input.exitLock();
        else this.pause();
      }
      return;
    }
    if (this.state === 'palette') {
      if (code === 'KeyE' && !event.repeat) this.closePalette();
      return;
    }
    if (this.state !== 'playing') return;

    if (code === 'Space' || code === 'Tab' || code === 'F1' || code === 'F3' || code.startsWith('Arrow')) {
      event.preventDefault();
    }
    if (event.repeat) return;
    switch (code) {
      case 'Space': {
        const now = performance.now();
        if (now - this.lastSpaceTap < DOUBLE_TAP_MS) {
          this.toggleFlight();
          this.lastSpaceTap = -Infinity;
        } else {
          this.lastSpaceTap = now;
        }
        break;
      }
      case 'KeyF':
        this.toggleFlight();
        break;
      case 'KeyE':
        this.openPalette();
        break;
      case 'KeyP':
        this.requestScreenshot();
        break;
      case 'F1':
        this.hudVisible = !this.hudVisible;
        this.ui.setHudVisible(this.hudVisible);
        break;
      case 'F3':
        this.settings.update({ stats: !this.settings.get().stats });
        break;
      default:
        if (code.startsWith('Digit')) {
          const digit = Number(code.slice(5));
          if (digit >= 1 && digit <= HOTBAR_SLOTS) this.selectSlot(digit - 1);
        }
    }
  }

  // ---- frame loop ----------------------------------------------------------

  private readonly frame = (now: number): void => {
    this.raf = requestAnimationFrame(this.frame);
    const elapsed = this.lastFrame === 0 ? 0 : (now - this.lastFrame) / 1000;
    this.lastFrame = now;
    // Clamp long frames (tab switch, debugger) so physics never takes a huge step.
    const dt = Math.min(elapsed, 0.1);
    this.measureFrame(elapsed);

    const running = this.state === 'menu' || this.state === 'playing';
    if (running) this.time += dt;

    if (this.state === 'playing') this.updatePlaying(dt);
    else if (this.state === 'menu') this.updateMenuCamera(dt);

    this.updateWorld();
    if (this.state !== 'menu') {
      this.camera.position.set(this.player.x, this.player.eyeY, this.player.z);
      this.camera.rotation.set(this.player.pitch, this.player.yaw, 0);
    }
    this.updateEnvironment();
    this.renderer.render(this.scene, this.camera);

    // The drawing buffer is only valid until the frame is presented, so capture
    // immediately after rendering.
    if (this.shotRequested) {
      this.shotRequested = false;
      const filename = screenshotFilename();
      void downloadCanvasPng(this.renderer.gl.domElement, filename).then((ok) => {
        this.ui.toast(ok ? `Saved ${filename} to your Downloads folder` : 'Could not save the screenshot');
      });
    }

    if (this.saveCountdown > 0) {
      this.saveCountdown -= elapsed;
      if (this.saveCountdown <= 0) this.saveEdits();
    }
    this.updateHud(elapsed);
  };

  private updatePlaying(dt: number): void {
    const settings = this.settings.get();
    const look = this.input.consumeLook();
    const speed = LOOK_SPEED * settings.sensitivity;
    this.player.yaw -= look.dx * speed;
    this.player.pitch = clamp(
      this.player.pitch - look.dy * speed * (settings.invertY ? -1 : 1),
      -MAX_PITCH,
      MAX_PITCH,
    );

    const keys = this.input.keys;
    const intent = this.intent;
    intent.forward = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
    intent.strafe = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
    const shift = keys.has('ShiftLeft') || keys.has('ShiftRight');
    intent.jump = keys.has('Space');
    intent.descend = shift;
    intent.sprint = shift;
    this.player.update(dt, intent, this.world);

    // Safety net: if anything ever drops the player out of the world, restart.
    if (this.player.y < -24) {
      this.player.placeAt(this.spawn.x, this.spawn.y, this.spawn.z, this.spawn.yaw, this.spawn.pitch);
    }
    this.updateInteraction(dt);
  }

  private updateInteraction(dt: number): void {
    const player = this.player;
    const cosPitch = Math.cos(player.pitch);
    const hit = raycast(
      this.world,
      player.x,
      player.eyeY,
      player.z,
      -Math.sin(player.yaw) * cosPitch,
      Math.sin(player.pitch),
      -Math.cos(player.yaw) * cosPitch,
      PLAYER.reach,
    );
    this.hit = hit;
    this.selection.set(hit);

    this.breakCooldown -= dt;
    this.placeCooldown -= dt;
    const buttons = this.input.buttons;
    const breakClick = this.input.consumeClick(0);
    const placeClick = this.input.consumeClick(2);
    if (!hit) return;

    if ((buttons[0] || breakClick) && this.breakCooldown <= 0) {
      if (BREAKABLE[hit.block] === 1) {
        this.world.setBlock(hit.x, hit.y, hit.z, Block.Air);
        this.sfx.dig();
      }
      this.breakCooldown = 0.22;
    }

    if ((buttons[2] || placeClick) && this.placeCooldown <= 0) {
      const id = this.hotbar[this.selectedSlot];
      const x = hit.x + hit.nx;
      const y = hit.y + hit.ny;
      const z = hit.z + hit.nz;
      const existing = this.world.getBlock(x, y, z);
      const replaceable = existing === Block.Air || existing === Block.Water;
      // Never build a solid block around the player.
      if (replaceable && y < WORLD_HEIGHT && (SOLID[id] === 0 || !player.intersectsBlock(x, y, z))) {
        this.world.setBlock(x, y, z, id);
        this.sfx.place();
      }
      this.placeCooldown = 0.2;
    }
  }

  /** Slow orbit behind the spawn point, looking along the spawn's facing. */
  private updateMenuCamera(dt: number): void {
    if (!this.reducedMotion) this.menuAngle += dt * MENU_ORBIT_SPEED;
    const angle = this.spawn.yaw + this.menuAngle;
    const x = this.spawn.x + Math.sin(angle) * MENU_ORBIT_RADIUS;
    const z = this.spawn.z + Math.cos(angle) * MENU_ORBIT_RADIUS;
    // Stay above any terrain the orbit passes over, easing so it never pops.
    const clearance = Math.max(this.spawn.y + MENU_ORBIT_HEIGHT, this.terrain.heightAt(Math.floor(x), Math.floor(z)) + 12);
    this.menuCameraY += (clearance - this.menuCameraY) * (1 - Math.exp(-2 * dt));
    this.camera.position.set(x, this.menuCameraY, z);
    this.camera.lookAt(
      this.spawn.x - Math.sin(angle) * MENU_LOOK_AHEAD,
      this.spawn.y,
      this.spawn.z - Math.cos(angle) * MENU_LOOK_AHEAD,
    );
  }

  private updateWorld(): void {
    const inMenu = this.state === 'menu';
    const centerX = inMenu ? this.camera.position.x : this.player.x;
    const centerZ = inMenu ? this.camera.position.z : this.player.z;
    const radius = this.settings.get().viewDistance;
    // The menu has no gameplay to keep smooth, so it may spend more per frame.
    const budget = inMenu ? 10 : 6;
    this.world.step(centerX, centerZ, radius, budget, (chunk: Chunk) => {
      this.chunkRenderer.apply(chunk, this.mesher.mesh(this.world, chunk));
    });

    if (this.world.takeEditsDirty()) this.saveCountdown = 1.5;

    if (inMenu && !this.spawnReady) {
      const pending = this.world.pendingAround(this.spawn.x, this.spawn.z, SPAWN_READY_RADIUS);
      if (pending === 0) {
        this.spawnReady = true;
        this.ui.setPlayProgress(null);
        if (this.options.autostart) this.startFromMenu();
      } else {
        this.ui.setPlayProgress(1 - pending / World.circleSize(SPAWN_READY_RADIUS));
      }
    }
  }

  private updateEnvironment(): void {
    const settings = this.settings.get();
    const underwater = this.state !== 'menu' && this.player.headInWater;
    // Fog ends half a chunk inside the loaded radius, so chunk edges are never
    // visible; both ends scale with the view distance setting.
    const fogFar = underwater ? 26 : (settings.viewDistance - 0.5) * CHUNK_SIZE;
    this.uniforms.uFogFar.value = fogFar;
    this.uniforms.uFogNear.value = underwater ? 0 : fogFar * 0.62;
    this.uniforms.uFogColor.value.copy(underwater ? UNDERWATER_FOG : HORIZON_FOG);
    // Clouds live above the terrain and can be seen past the fogged terrain edge.
    this.uniforms.uCloudFogFar.value = Math.max(330, settings.viewDistance * CHUNK_SIZE * 1.6);
    this.uniforms.uCloudFogNear.value = this.uniforms.uCloudFogFar.value * 0.45;
    this.uniforms.uTime.value = this.time;

    this.sky.update(this.camera, underwater);
    this.clouds.mesh.visible = settings.clouds && !underwater;
    this.clouds.update(this.camera.position, this.time);
    this.ui.setUnderwater(underwater);
  }

  // ---- HUD and stats -------------------------------------------------------

  private updateHud(elapsed: number): void {
    this.hudTimer -= elapsed;
    if (this.hudTimer > 0) return;
    this.hudTimer = 0.1;

    const player = this.player;
    const mode: PlayerMode = player.flying ? 'flying' : player.inWater ? 'swimming' : 'walking';
    this.ui.setMode(mode);
    this.ui.setCoords(player.x, player.y, player.z);

    if (this.settings.get().stats) {
      const s = this.statsSnapshot();
      this.ui.setStats(
        `${s.fps.toFixed(0)} fps · ${s.frameMs.toFixed(1)} ms\n` +
          `chunks ${s.chunks} · draws ${s.drawCalls} · tris ${(s.triangles / 1000).toFixed(0)}k\n` +
          `geometries ${s.geometries} · pending ${s.pending}`,
      );
    }
  }

  private measureFrame(elapsed: number): void {
    this.fpsFrames++;
    this.fpsTime += elapsed;
    if (this.fpsTime >= 0.5) {
      this.fps = this.fpsFrames / this.fpsTime;
      this.frameMs = (this.fpsTime / this.fpsFrames) * 1000;
      this.fpsFrames = 0;
      this.fpsTime = 0;
    }
  }

  private pendingAtPlayer(): number {
    return this.world.pendingAround(this.player.x, this.player.z, this.settings.get().viewDistance);
  }

  private pendingAtCamera(): number {
    return this.world.pendingAround(this.camera.position.x, this.camera.position.z, this.settings.get().viewDistance);
  }

  private statsSnapshot(): GameStats {
    const info = this.renderer.gl.info;
    return {
      state: this.state,
      seed: this.seed,
      fps: this.fps,
      frameMs: this.frameMs,
      chunks: this.world.chunks.size,
      pending: this.state === 'menu' ? this.pendingAtCamera() : this.pendingAtPlayer(),
      drawCalls: info.render.calls,
      triangles: info.render.triangles,
      geometries: info.memory.geometries,
    };
  }

  /** Stop the loop and release every listener and GPU resource. Used by hot reload. */
  dispose(): void {
    this.saveEdits();
    cancelAnimationFrame(this.raf);
    this.listeners.abort();
    this.input.dispose();
    for (const chunk of this.world.chunks.values()) this.chunkRenderer.dispose(chunk);
    this.renderer.gl.dispose();
    if (window.loamlight === this.debugApi) delete window.loamlight;
  }
}
