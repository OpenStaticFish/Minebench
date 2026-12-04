/**
 * Shared constants. World dimensions live here because both the data layer
 * (chunks, mesher) and the render layer need them.
 */

/** Horizontal size of a chunk in blocks. Chunks are full-height columns. */
export const CHUNK_SIZE = 16;
/** World height in blocks. Chunks are CHUNK_SIZE x WORLD_HEIGHT x CHUNK_SIZE. */
export const WORLD_HEIGHT = 96;
/** Blocks with y < SEA_LEVEL that are not solid are filled with water. */
export const SEA_LEVEL = 34;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT;

/**
 * Vertex positions are stored as Int16 in 1/16 block units so a vertex takes
 * 6 bytes instead of 12. The chunk shader multiplies by 1 / POSITION_SCALE.
 */
export const POSITION_SCALE = 16;

export const DEFAULT_SEED = 'loamlight';

export const PLAYER = {
  halfWidth: 0.3,
  height: 1.8,
  eyeHeight: 1.62,
  walkSpeed: 4.4,
  sprintSpeed: 6.8,
  flySpeed: 11,
  flyVerticalSpeed: 9,
  swimSpeed: 2.8,
  jumpSpeed: 8.6,
  gravity: 28,
  terminalSpeed: 48,
  /** How far the player can reach when breaking or placing blocks. */
  reach: 6,
  /** Longest physics sub-step; keeps per-step displacement well below one block. */
  maxStep: 1 / 120,
} as const;

export const SETTINGS_LIMITS = {
  viewDistance: { min: 4, max: 12, step: 1, default: 8 },
  sensitivity: { min: 0.2, max: 3, step: 0.05, default: 1 },
  fov: { min: 60, max: 100, step: 1, default: 75 },
} as const;

/** Radians of rotation per pixel of mouse movement at sensitivity 1. */
export const LOOK_SPEED = 0.0022;
