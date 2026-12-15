import './styles.css';
import { SoundRig } from './game/audio';
import {
  Block,
  HOTBAR_BLOCKS,
  isLiquidBlock,
  isPlantBlock,
  isSolidBlock,
  type BlockId,
} from './game/blocks';
import {
  DEFAULT_SEED,
  DEFAULT_SEED_LABEL,
  GAME_VERSION,
  PLAYER_HALF_WIDTH,
  PLAYER_HEIGHT,
  REACH_DISTANCE,
  WORLD_HEIGHT,
} from './game/constants';
import { GameEngine } from './game/engine';
import { InputController } from './game/input';
import { Player } from './game/player';
import { blockIntersectsAabb, raycastVoxel, type VoxelHit } from './game/raycast';
import { findScenicSpawn } from './game/spawn';
import {
  BIOME_LABELS,
  biomeAt,
  columnInfo,
} from './game/terrain';
import { createArtPack } from './game/textures';
import { loadSettings, type Settings } from './settings';
import { GameUi, type AppState } from './ui';

const MENU_FOV = 58;

interface MenuCameraPose {
  px: number;
  py: number;
  pz: number;
  tx: number;
  ty: number;
  tz: number;
}

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas');
  if (!(canvas instanceof HTMLCanvasElement)) throw new Error('Canvas element missing');

  const initialSettings = loadSettings();
  const art = createArtPack();
  const spawn = findScenicSpawn(DEFAULT_SEED);

  let engine: GameEngine;
  try {
    engine = new GameEngine(canvas, DEFAULT_SEED, art);
  } catch (error) {
    console.error('WebGL initialisation failed', error);
    const errorEl = document.getElementById('webgl-error');
    const veil = document.getElementById('loading-veil');
    const menu = document.getElementById('main-menu');
    if (errorEl) errorEl.hidden = false;
    if (veil) veil.hidden = true;
    if (menu) menu.hidden = true;
    return;
  }

  let settings: Settings = initialSettings;
  engine.setViewDistance(settings.viewDistance);

  const sound = new SoundRig();
  sound.setEnabled(settings.sound);
  const player = new Player();
  player.resetAt(spawn.x + 0.5, spawn.y + 0.001, spawn.z + 0.5, spawn.yaw, spawn.pitch);

  // Menu backdrop camera: a slow, elevated drift just above the treetops
  // behind the player spawn, framing the same bay vista seen on entering the
  // world. Aimed slightly downward so terrain fills the lower frame and the
  // low sun sits in the upper sky.
  const computeMenuCamera = (timeSec: number): MenuCameraPose => {
    const fwdX = spawn.forwardX;
    const fwdZ = spawn.forwardZ;
    const rightX = -spawn.forwardZ;
    const rightZ = spawn.forwardX;
    const sway = Math.sin(timeSec * 0.085) * 2.6;
    const dolly = Math.sin(timeSec * 0.052 + 0.7) * 1.1;
    const back = 10.5 + dolly;
    const camX = spawn.x + 0.5 - fwdX * back + rightX * (sway + 0.4);
    const camZ = spawn.z + 0.5 - fwdZ * back + rightZ * (sway + 0.4);
    const ground = columnInfo(engine.world.seed, Math.floor(camX), Math.floor(camZ)).surface;
    const camY = Math.max(ground + 8, spawn.y + 8.4) + Math.sin(timeSec * 0.08) * 0.45;
    const lookAhead = 26;
    return {
      px: camX,
      py: camY,
      pz: camZ,
      tx: spawn.x + 0.5 + fwdX * lookAhead,
      ty: camY - 5.2,
      tz: spawn.z + 0.5 + fwdZ * lookAhead,
    };
  };

  const menuBasePose = computeMenuCamera(0);
  const menuFocusX = menuBasePose.px;
  const menuFocusZ = menuBasePose.pz;

  let state: AppState = 'menu';
  let loading = true;
  let pointerLocked = false;
  let pointerLockError = false;
  let elapsed = 0;
  let lastFrame = performance.now();
  let repeatButton: number | null = null;
  let repeatNextAt = 0;
  let lastDeniedAt = -Infinity;
  let lastDeniedSoundAt = -Infinity;
  let lastBiomeCheck = 0;

  let ui: GameUi;
  let input: InputController;

  const applySettings = (next: Settings): void => {
    settings = next;
    engine.setViewDistance(next.viewDistance);
    engine.setFov(state === 'menu' ? MENU_FOV : next.fov);
    sound.setEnabled(next.sound);
  };

  const refreshHud = (): void => {
    const biome = BIOME_LABELS[biomeAt(engine.world.seed, Math.floor(player.x), Math.floor(player.z))];
    ui.updateHud({
      flying: player.flying,
      biome,
      x: Math.floor(player.x),
      y: Math.floor(player.y),
      z: Math.floor(player.z),
      underwater: player.headInWater,
    });
  };

  const updatePlayerCamera = (): void => {
    engine.camera.position.set(player.x, player.eyeY(), player.z);
    engine.camera.rotation.order = 'YXZ';
    engine.camera.rotation.set(player.pitch, player.yaw, 0);
  };

  const currentTarget = (): VoxelHit | null => {
    return raycastVoxel(
      engine.world,
      { x: player.x, y: player.eyeY(), z: player.z },
      player.look(),
      REACH_DISTANCE,
    );
  };

  const updateHighlight = (): void => {
    const hit = currentTarget();
    engine.setHighlight(hit ? { x: hit.x, y: hit.y, z: hit.z } : null);
  };

  const selectSlot = (index: number): void => {
    const count = HOTBAR_BLOCKS.length;
    const next = ((index % count) + count) % count;
    ui.setHotbarSelection(next);
    sound.click();
  };

  const notifyDenied = (message: string): void => {
    const now = performance.now();
    if (now - lastDeniedAt > 1400) {
      ui.toast(message, 'warn');
      lastDeniedAt = now;
    }
    if (now - lastDeniedSoundAt > 420) {
      sound.denied();
      lastDeniedSoundAt = now;
    }
  };

  const breakTargetedBlock = (): void => {
    if (state !== 'playing' || loading) return;
    const hit = currentTarget();
    if (!hit) return;
    if (hit.block === Block.Bedrock) {
      notifyDenied('Deepstone cannot be broken');
      return;
    }
    const brokenId = hit.block as BlockId;
    engine.setBlock(hit.x, hit.y, hit.z, Block.Air);
    engine.emitBlockParticles(hit.x, hit.y, hit.z, brokenId);

    // Plants pop off when the block beneath them is removed.
    if (!isPlantBlock(hit.block)) {
      const aboveId = engine.world.getBlock(hit.x, hit.y + 1, hit.z);
      if (aboveId === Block.TallGrass || aboveId === Block.EmberFlower) {
        engine.setBlock(hit.x, hit.y + 1, hit.z, Block.Air);
        engine.emitBlockParticles(hit.x, hit.y + 1, hit.z, aboveId);
      }
    }

    sound.breakBlock(hit.block);
    updateHighlight();
  };

  const placeSelectedBlock = (): void => {
    if (state !== 'playing' || loading) return;
    const hit = currentTarget();
    if (!hit) return;
    if (hit.nx === 0 && hit.ny === 0 && hit.nz === 0) return;

    const px = hit.x + hit.nx;
    const py = hit.y + hit.ny;
    const pz = hit.z + hit.nz;
    if (py < 1 || py >= WORLD_HEIGHT) {
      notifyDenied('Outside the buildable height');
      return;
    }
    const existing = engine.world.getBlock(px, py, pz);
    if (existing !== Block.Air && !isLiquidBlock(existing) && !isPlantBlock(existing)) return;

    const slot = ui.getSelectedSlot();
    const blockId = HOTBAR_BLOCKS[slot] ?? Block.Grass;
    const playerBox = {
      minX: player.x - PLAYER_HALF_WIDTH,
      maxX: player.x + PLAYER_HALF_WIDTH,
      minY: player.y,
      maxY: player.y + PLAYER_HEIGHT,
      minZ: player.z - PLAYER_HALF_WIDTH,
      maxZ: player.z + PLAYER_HALF_WIDTH,
    };
    if (blockIntersectsAabb(px, py, pz, playerBox)) {
      notifyDenied('Too close — that spot is inside you');
      return;
    }

    engine.setBlock(px, py, pz, blockId);
    sound.placeBlock();
    updateHighlight();
  };

  const toggleFlight = (): void => {
    if (state !== 'playing' || loading) return;
    const next = !player.flying;
    player.setFlying(next);
    sound.toggleFly(next);
    refreshHud();
    ui.toast(
      next
        ? 'Creative flight on — hold Space to rise, Shift to descend'
        : 'Creative flight off — gravity resumed',
      'info',
    );
  };

  const startRepeat = (button: number, delaySeconds: number): void => {
    repeatButton = button;
    repeatNextAt = performance.now() + delaySeconds * 1000;
  };

  const handleHeldRepeat = (now: number): void => {
    if (repeatButton === null) return;
    if (!input.isMouseDown(repeatButton)) {
      repeatButton = null;
      return;
    }
    if (now < repeatNextAt) return;
    if (repeatButton === 0) {
      breakTargetedBlock();
      repeatNextAt = now + 170;
    } else if (repeatButton === 2) {
      placeSelectedBlock();
      repeatNextAt = now + 200;
    }
  };

  const refreshPointerHint = (): void => {
    if (state !== 'playing' || loading || input.isPointerLocked()) {
      ui.setPointerHint(null);
      return;
    }
    if (pointerLockError) {
      ui.setPointerHint('Mouse capture unavailable — click blocks directly to edit');
    } else {
      ui.setPointerHint('Click the view to capture the mouse');
    }
  };

  const performPointerLockRequest = (): void => {
    pointerLockError = false;
    input.requestPointerLock();
  };

  const pauseGame = (): void => {
    if (state !== 'playing') return;
    state = 'paused';
    loading = false;
    repeatButton = null;
    input.setEnabled(false);
    input.exitPointerLock();
    engine.setHighlight(null);
    ui.hideLoading();
    ui.showState('paused');
    ui.setReady(true);
    ui.setPointerHint(null);
    const stats = engine.getStats();
    ui.setPauseStats({
      renderedChunks: stats.renderedChunks,
      loadedChunks: stats.loadedChunks,
      drawCalls: stats.drawCalls,
      triangles: stats.triangles,
      edits: engine.world.editCount,
    });
    const resumeButton = document.getElementById('btn-resume');
    if (resumeButton instanceof HTMLButtonElement) resumeButton.focus();
  };

  const resumeGame = (): void => {
    if (state !== 'paused' || ui.isDialogOpen()) return;
    state = 'playing';
    ui.showState('playing');
    ui.setReady(true);
    input.setEnabled(true);
    sound.click();
    performPointerLockRequest();
    refreshPointerHint();
    refreshHud();
  };

  const startGameFromMenu = (): void => {
    if (state !== 'menu' || loading) return;
    state = 'playing';
    loading = true;
    repeatButton = null;
    ui.setReady(false);
    ui.showState('playing');
    engine.setFov(settings.fov);

    // Re-enter at the scenic spawn; if the player built over it, land on top.
    let spawnY = spawn.y + 0.001;
    const feetBlock = engine.world.getBlock(spawn.x, spawn.y, spawn.z);
    const headBlock = engine.world.getBlock(spawn.x, spawn.y + 1, spawn.z);
    if (isSolidBlock(feetBlock) || isSolidBlock(headBlock)) {
      spawnY = engine.world.highestSolid(spawn.x, spawn.z) + 1.001;
    }
    player.resetAt(spawn.x + 0.5, spawnY, spawn.z + 0.5, spawn.yaw, spawn.pitch);
    updatePlayerCamera();
    refreshHud();

    ui.showLoading('Entering the valley', 'Carving terrain and chunk meshes…');
    sound.click();
    performPointerLockRequest();
    input.setEnabled(false);
  };

  const quitToMenu = (): void => {
    if (state === 'menu') return;
    state = 'menu';
    loading = true;
    repeatButton = null;
    ui.closeDialogs();
    input.setEnabled(false);
    input.exitPointerLock();
    engine.setHighlight(null);
    engine.setFov(MENU_FOV);
    ui.showState('menu');
    ui.setReady(false);
    ui.setPointerHint(null);
    ui.showLoading('Returning to the valley', 'Re-centering the postcard view…');
    sound.click();
  };

  const captureFrame = (): void => {
    if (state === 'menu') return;
    engine.render();
    const stamp = new Date()
      .toISOString()
      .replace(/[:.]/g, '-')
      .replace('T', '_')
      .slice(0, 19);
    const filename = `lumenvale-frame-${stamp}.png`;
    canvas.toBlob((blob) => {
      if (!blob) {
        ui.toast('Could not capture this frame', 'warn');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2500);
      ui.toast(`Frame saved: ${filename}`, 'success');
      sound.capture();
    }, 'image/png');
  };

  const handleKeyPress = (code: string): void => {
    if (state !== 'playing' || loading) return;
    if (code === 'DoubleTapSpace' || code === 'KeyF') {
      toggleFlight();
      return;
    }
    if (code === 'KeyP') {
      captureFrame();
      return;
    }
    if (code.startsWith('Digit')) {
      const n = Number.parseInt(code.slice(5), 10);
      if (Number.isFinite(n) && n >= 1 && n <= HOTBAR_BLOCKS.length) {
        selectSlot(n - 1);
      }
    }
  };

  const handleMouseButton = (button: number, _event: MouseEvent): void => {
    if (state !== 'playing' || loading) return;
    if (!input.isPointerLocked() && !pointerLockError) {
      performPointerLockRequest();
      return;
    }
    if (button === 0) {
      breakTargetedBlock();
      startRepeat(0, 0.26);
    } else if (button === 2) {
      placeSelectedBlock();
      startRepeat(2, 0.27);
    } else if (button === 1) {
      const hit = currentTarget();
      if (hit) {
        const index = HOTBAR_BLOCKS.findIndex((id) => id === hit.block);
        if (index >= 0) selectSlot(index);
      }
    }
  };

  const handlePointerLockChange = (locked: boolean): void => {
    pointerLocked = locked;
    if (locked) pointerLockError = false;
    if (state === 'playing' && !loading) {
      if (!locked) {
        pauseGame();
        return;
      }
      refreshPointerHint();
    }
  };

  const handlePointerLockError = (): void => {
    pointerLockError = true;
    pointerLocked = false;
    refreshPointerHint();
  };

  input = new InputController(canvas, {
    onKeyPress: (code) => handleKeyPress(code),
    onMouseButton: (button, event) => handleMouseButton(button, event),
    onMouseLook: (dx, dy) => {
      if (state === 'playing' && !loading) player.applyLook(dx, dy, settings.sensitivity);
    },
    onWheel: (deltaY) => {
      if (state !== 'playing' || loading || deltaY === 0) return;
      selectSlot(ui.getSelectedSlot() + (deltaY > 0 ? 1 : -1));
    },
    onPointerLockChange: (locked) => handlePointerLockChange(locked),
    onPointerLockError: () => handlePointerLockError(),
  });

  ui = new GameUi(
    art,
    initialSettings,
    {
      onPlay: () => startGameFromMenu(),
      onResume: () => resumeGame(),
      onQuit: () => quitToMenu(),
      onCapture: () => captureFrame(),
      onPause: () => pauseGame(),
      onSettingsChange: (next) => applySettings(next),
      onSelectBlock: (index) => selectSlot(index),
      onDialogChange: (open) => {
        input.setEnabled(!open && state === 'playing' && !loading);
        if (open) {
          repeatButton = null;
          input.clearState();
        }
      },
    },
    {
      seedLabel: DEFAULT_SEED_LABEL,
      biome: BIOME_LABELS[spawn.biome],
    },
  );

  input.attach();
  ui.showState('menu');
  ui.setReady(false);
  ui.showLoading('Shaping the valley', 'Generating terrain and chunk meshes…');
  engine.setFov(MENU_FOV);

  // Global shortcuts for menu/pause and Escape handling. Gameplay keys go
  // through InputController while the game is actually in play.
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    if (ui.isDialogOpen()) return;
    const target = event.target;
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    if (event.code === 'Escape') {
      if (state === 'playing') {
        event.preventDefault();
        pauseGame();
      } else if (state === 'paused') {
        event.preventDefault();
        resumeGame();
      }
      return;
    }
    if (state === 'menu' && !loading) {
      if (event.code === 'Enter') {
        event.preventDefault();
        startGameFromMenu();
      } else if (event.code === 'KeyH') {
        ui.openDialog('dialog-help');
      }
    } else if (state === 'paused') {
      if (event.code === 'KeyP') {
        captureFrame();
      }
    }
  });

  window.addEventListener('resize', () => engine.resize());
  window.addEventListener('message', (event: MessageEvent) => {
    if (event.data === 'lumenvale-ping') {
      window.postMessage('lumenvale-pong', '*');
    }
  });

  // Small read-only-ish debug surface used by the screenshot workflow and
  // manual inspection in the browser console. It does not fabricate state.
  const debugApi = {
    version: GAME_VERSION,
    getState: () => {
      const progress =
        state === 'menu'
          ? engine.getProgress(menuFocusX, menuFocusZ)
          : engine.getProgress(player.x, player.z);
      return {
        state,
        loading,
        ready: document.body.dataset.ready === '1',
        pointerLocked,
        pointerLockError,
        selectedSlot: ui.getSelectedSlot(),
        settings: { ...settings },
        player: {
          x: player.x,
          y: player.y,
          z: player.z,
          yaw: player.yaw,
          pitch: player.pitch,
          flying: player.flying,
          onGround: player.onGround,
          inWater: player.inWater,
        },
        spawn: { x: spawn.x, z: spawn.z, yaw: spawn.yaw, biome: spawn.biome },
        progress,
        stats: engine.getStats(),
        edits: engine.world.editCount,
      };
    },
    openHelp: () => ui.openDialog('dialog-help'),
    openSettings: () => ui.openDialog('dialog-settings'),
    selectSlot: (index: number) => selectSlot(index),
    /** QA helper: reposition the player for checking views and physics. */
    setPose: (pose: {
      x?: number;
      y?: number;
      z?: number;
      yaw?: number;
      pitch?: number;
      flying?: boolean;
      resetVelocity?: boolean;
    }) => {
      if (typeof pose.x === 'number') player.x = pose.x;
      if (typeof pose.y === 'number') player.y = pose.y;
      if (typeof pose.z === 'number') player.z = pose.z;
      if (typeof pose.yaw === 'number') player.yaw = pose.yaw;
      if (typeof pose.pitch === 'number') player.pitch = pose.pitch;
      if (typeof pose.flying === 'boolean') player.flying = pose.flying;
      if (pose.resetVelocity !== false) {
        player.vx = 0;
        player.vy = 0;
        player.vz = 0;
      }
      updatePlayerCamera();
      refreshHud();
    },
  };
  (window as unknown as { __lumenvale?: typeof debugApi }).__lumenvale = debugApi;

  const frame = (now: number): void => {
    window.requestAnimationFrame(frame);
    const rawDt = (now - lastFrame) / 1000;
    lastFrame = now;
    const dt = Math.max(0, Math.min(rawDt, 0.05));
    elapsed += dt;

    if (state === 'menu') {
      const pose = computeMenuCamera(elapsed);
      engine.camera.position.set(pose.px, pose.py, pose.pz);
      engine.camera.lookAt(pose.tx, pose.ty, pose.tz);
      engine.updateStreaming(menuFocusX, menuFocusZ, loading ? 10 : 4.5);
      const progress = engine.getProgress(menuFocusX, menuFocusZ);
      if (loading) {
        ui.updateLoading(
          progress.done,
          progress.total,
          `Sculpting hills, caves and trees · ${progress.done}/${progress.total} chunks`,
        );
        if (progress.complete && ui.canHideLoadingNow()) {
          loading = false;
          ui.hideLoading();
          ui.setReady(true);
        }
      }
      engine.update(dt, elapsed);
      engine.render();
      return;
    }

    if (state === 'playing') {
      if (loading) {
        updatePlayerCamera();
        engine.updateStreaming(player.x, player.z, 10);
        const progress = engine.getProgress(player.x, player.z);
        ui.updateLoading(
          progress.done,
          progress.total,
          `Carving terrain and chunk meshes · ${progress.done}/${progress.total} chunks`,
        );
        if (progress.complete && ui.canHideLoadingNow()) {
          loading = false;
          ui.hideLoading();
          ui.setReady(true);
          input.setEnabled(!ui.isDialogOpen());
          refreshPointerHint();
          refreshHud();
        }
      } else {
        player.update(dt, input.getMoveInput(), engine.world);
        handleHeldRepeat(now);
        updatePlayerCamera();
        updateHighlight();
        engine.updateStreaming(player.x, player.z, 4.5);
        if (now - lastBiomeCheck > 90) {
          lastBiomeCheck = now;
          refreshHud();
        }
      }
      engine.update(dt, elapsed);
      engine.render();
      return;
    }

    // Paused: keep the world alive gently behind the pause panel.
    engine.update(0, elapsed);
    engine.render();
  };
  window.requestAnimationFrame(frame);
}

bootstrap();
