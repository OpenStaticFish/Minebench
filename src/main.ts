import '@fontsource-variable/pixelify-sans';
import './style.css';
import { DEFAULT_SEED } from './game/config';
import type { Pose } from './game/debug';
import { Game } from './game/Game';
import { showFatalError } from './ui/UI';

/**
 * URL parameters (all optional):
 *   seed=<text>               world seed, defaults to "loamlight"
 *   autostart=1               skip the menu and play without pointer lock
 *   hud=0                     start with the HUD hidden
 *   pose=x,y,z,yaw,pitch      camera pose in blocks and degrees (with autostart)
 */
function parsePose(text: string | null): Pose | null {
  if (!text) return null;
  const parts = text.split(',').map(Number);
  if (parts.length !== 5 || parts.some((value) => !Number.isFinite(value))) return null;
  const [x, y, z, yaw, pitch] = parts;
  return { x, y, z, yaw: (yaw * Math.PI) / 180, pitch: (pitch * Math.PI) / 180 };
}

function boot(): void {
  const canvas = document.getElementById('game');
  const uiRoot = document.getElementById('ui');
  if (!(canvas instanceof HTMLCanvasElement) || !(uiRoot instanceof HTMLElement)) return;

  if (typeof WebGL2RenderingContext === 'undefined') {
    showFatalError(uiRoot, 'This browser or device does not provide WebGL 2, which Loamlight needs to draw the world.');
    return;
  }

  const params = new URLSearchParams(window.location.search);
  try {
    const game = new Game(canvas, uiRoot, {
      seed: params.get('seed')?.trim().slice(0, 32) || DEFAULT_SEED,
      autostart: params.get('autostart') === '1',
      hud: params.get('hud') !== '0',
      pose: parsePose(params.get('pose')),
    });
    // During development, tear the old instance down before a hot reload
    // replaces this module, so there is never a second game loop running.
    import.meta.hot?.dispose(() => game.dispose());
  } catch (error) {
    console.error(error);
    showFatalError(
      uiRoot,
      'The WebGL renderer could not be started. Check that hardware acceleration is enabled in the browser, then reload.',
    );
  }
}

boot();
