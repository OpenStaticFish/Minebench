/**
 * Types shared between the game and the automation surface it exposes on
 * `window.loamlight`. Kept in their own module so scripts and tests can import
 * them without pulling in the renderer.
 */
import type { ScreenState } from '../ui/UI';

export interface Pose {
  /** Feet position. */
  x: number;
  y: number;
  z: number;
  /** Radians; 0 looks towards -z, positive turns left. */
  yaw: number;
  pitch: number;
}

export interface GameStats {
  state: ScreenState;
  seed: string;
  fps: number;
  frameMs: number;
  chunks: number;
  /** Chunks inside the view radius that are not meshed yet. */
  pending: number;
  drawCalls: number;
  triangles: number;
  /** Live GPU geometry count; should stay bounded as chunks load and unload. */
  geometries: number;
}

/** Read-only snapshot of the player, for automated checks. */
export interface PlayerInfo {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  flying: boolean;
  onGround: boolean;
  inWater: boolean;
}

/** Small surface for automation and debugging (see README). */
export interface DebugApi {
  state(): ScreenState;
  /** Menu is showing and the whole view radius around it is meshed. */
  menuReady(): boolean;
  /** Playing, with the whole view radius around the player meshed. */
  worldReady(): boolean;
  stats(): GameStats;
  /** Teleport the player and hold them there (flight on). */
  setPose(pose: Pose): void;
  player(): PlayerInfo;
  /** Block id at a world position (0 = air or not loaded). */
  blockAt(x: number, y: number, z: number): number;
  /** The block the player is aiming at, or null. */
  target(): { x: number; y: number; z: number; block: number } | null;
}

declare global {
  interface Window {
    loamlight?: DebugApi;
  }
}
