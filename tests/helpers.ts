import { CHUNK_SIZE, WORLD_HEIGHT } from '../src/game/config';
import type { Chunk } from '../src/world/chunk';
import { World } from '../src/world/world';

export type BlockFn = (x: number, y: number, z: number) => number;

/**
 * A world whose blocks come from a plain function of world coordinates, for
 * tests that need exact geometry (meshing, physics, ray casting).
 */
export function functionWorld(fn: BlockFn, radius = 1): World {
  const world = new World({
    generateChunk(cx, cz, blocks) {
      for (let y = 0; y < WORLD_HEIGHT; y++) {
        for (let z = 0; z < CHUNK_SIZE; z++) {
          for (let x = 0; x < CHUNK_SIZE; x++) {
            blocks[(y << 8) | (z << 4) | x] = fn(cx * CHUNK_SIZE + x, y, cz * CHUNK_SIZE + z);
          }
        }
      }
    },
  });
  loadAround(world, 0, 0, radius);
  return world;
}

/** Run the loader to completion around a position, marking chunks as meshed. */
export function loadAround(world: World, x: number, z: number, radius: number): void {
  world.step(x, z, radius, 1000, (chunk: Chunk) => {
    chunk.meshed = true;
  });
}

/** Simulate `seconds` of game time in 60 Hz frames. */
export function simulate(
  seconds: number,
  step: (dt: number) => void,
): void {
  const frames = Math.round(seconds * 60);
  for (let i = 0; i < frames; i++) step(1 / 60);
}
