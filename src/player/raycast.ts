/**
 * Voxel ray casting (Amanatides & Woo grid traversal): steps through exactly
 * the cells the ray crosses, so the cost is proportional to the reach rather
 * than to the number of blocks in range.
 */
import { Block } from '../world/blocks';
import type { World } from '../world/world';

export interface RayHit {
  /** Coordinates of the block that was hit. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  /** Outward normal of the face the ray entered through. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  readonly block: number;
  readonly distance: number;
}

/** Air and water are passed through; everything else stops the ray. */
export function raycast(
  world: World,
  ox: number,
  oy: number,
  oz: number,
  dx: number,
  dy: number,
  dz: number,
  maxDistance: number,
): RayHit | null {
  let x = Math.floor(ox);
  let y = Math.floor(oy);
  let z = Math.floor(oz);
  const stepX = dx > 0 ? 1 : -1;
  const stepY = dy > 0 ? 1 : -1;
  const stepZ = dz > 0 ? 1 : -1;
  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;
  // Distance along the ray at which each axis crosses into the next cell.
  let tMaxX = dx !== 0 ? (dx > 0 ? x + 1 - ox : ox - x) * tDeltaX : Infinity;
  let tMaxY = dy !== 0 ? (dy > 0 ? y + 1 - oy : oy - y) * tDeltaY : Infinity;
  let tMaxZ = dz !== 0 ? (dz > 0 ? z + 1 - oz : oz - z) * tDeltaZ : Infinity;
  let nx = 0;
  let ny = 0;
  let nz = 0;
  let distance = 0;

  // The ray cannot cross more than a few dozen cells within reach; the cap is
  // only a guard against a zero direction vector.
  for (let i = 0; i < 256; i++) {
    const block = world.getBlock(x, y, z);
    if (block !== Block.Air && block !== Block.Water) {
      return { x, y, z, nx, ny, nz, block, distance };
    }
    if (tMaxX < tMaxY && tMaxX < tMaxZ) {
      distance = tMaxX;
      x += stepX;
      tMaxX += tDeltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY < tMaxZ) {
      distance = tMaxY;
      y += stepY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      distance = tMaxZ;
      z += stepZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }
    if (distance > maxDistance) return null;
  }
  return null;
}
