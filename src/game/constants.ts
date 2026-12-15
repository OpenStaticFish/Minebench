export const CHUNK_SIZE = 16;
export const WORLD_HEIGHT = 96;
export const SEA_LEVEL = 30;

export const GAME_NAME = 'LUMENVALE';
export const GAME_TAGLINE = 'A pocket-sized voxel world, yours to reshape.';
export const GAME_VERSION = '0.1.0 · Creative Slice';

/** Deterministic world seed for the default postcard view. */
export const DEFAULT_SEED = 2026;
export const DEFAULT_SEED_LABEL = 'LUMEN-2026';

export const EYE_HEIGHT = 1.64;
export const PLAYER_HALF_WIDTH = 0.3;
export const PLAYER_HEIGHT = 1.8;
export const REACH_DISTANCE = 6;

/** Sun direction (XZ), shared by the sky shader and scenic viewpoint picker. */
export const SUN_AZIMUTH = { x: -0.62, z: 0.4 } as const;

export const MIN_VIEW_DISTANCE = 3;
export const MAX_VIEW_DISTANCE = 8;
export const DEFAULT_SETTINGS = {
  viewDistance: 6,
  sensitivity: 1,
  fov: 78,
  sound: true,
} as const;
