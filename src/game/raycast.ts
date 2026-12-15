import { Block } from './blocks';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface BlockSource {
  getBlock(wx: number, wy: number, wz: number): number;
}

export interface VoxelHit {
  /** Integer block coordinates that were hit. */
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly block: number;
  /** Face normal pointing out of the hit block. */
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
  /** Distance along the ray. */
  readonly distance: number;
}

export interface RaycastOptions {
  /** Water is transparent to the build ray by default. */
  readonly skipLiquid?: boolean;
  readonly skipPlants?: boolean;
}

/**
 * Amanatides & Woo voxel traversal. Walks grid cells in order, so it is both
 * exact for editing and much cheaper than raycasting chunk meshes.
 */
export function raycastVoxel(
  source: BlockSource,
  origin: Vec3,
  direction: Vec3,
  maxDistance: number,
  options: RaycastOptions = {},
): VoxelHit | null {
  const skipLiquid = options.skipLiquid ?? true;
  const skipPlants = options.skipPlants ?? false;

  const len = Math.hypot(direction.x, direction.y, direction.z);
  if (len < 1e-6) return null;
  const dx = direction.x / len;
  const dy = direction.y / len;
  const dz = direction.z / len;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = dx === 0 ? Infinity : Math.abs(1 / dx);
  const tDeltaY = dy === 0 ? Infinity : Math.abs(1 / dy);
  const tDeltaZ = dz === 0 ? Infinity : Math.abs(1 / dz);

  let tMaxX =
    dx > 0 ? (x + 1 - origin.x) * tDeltaX : dx < 0 ? (origin.x - x) * tDeltaX : Infinity;
  let tMaxY =
    dy > 0 ? (y + 1 - origin.y) * tDeltaY : dy < 0 ? (origin.y - y) * tDeltaY : Infinity;
  let tMaxZ =
    dz > 0 ? (z + 1 - origin.z) * tDeltaZ : dz < 0 ? (origin.z - z) * tDeltaZ : Infinity;

  let nx = 0;
  let ny = 0;
  let nz = 0;
  let distance = 0;

  const isTarget = (id: number): boolean => {
    if (id === Block.Air) return false;
    if (skipLiquid && id === Block.Water) return false;
    if (skipPlants && (id === Block.TallGrass || id === Block.EmberFlower)) return false;
    return true;
  };

  // If the camera starts inside a non-air block, target it immediately.
  const startBlock = source.getBlock(x, y, z);
  if (isTarget(startBlock)) {
    return { x, y, z, block: startBlock, nx: 0, ny: 0, nz: 0, distance: 0 };
  }

  for (let i = 0; i < 512; i++) {
    if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
      x += stepX;
      distance = tMaxX;
      tMaxX += tDeltaX;
      nx = -stepX;
      ny = 0;
      nz = 0;
    } else if (tMaxY <= tMaxZ) {
      y += stepY;
      distance = tMaxY;
      tMaxY += tDeltaY;
      nx = 0;
      ny = -stepY;
      nz = 0;
    } else {
      z += stepZ;
      distance = tMaxZ;
      tMaxZ += tDeltaZ;
      nx = 0;
      ny = 0;
      nz = -stepZ;
    }

    if (distance > maxDistance) return null;

    const block = source.getBlock(x, y, z);
    if (isTarget(block)) {
      return { x, y, z, block, nx, ny, nz, distance };
    }
  }

  return null;
}

export interface Aabb {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
}

export function blockIntersectsAabb(
  bx: number,
  by: number,
  bz: number,
  box: Aabb,
): boolean {
  return (
    bx + 1 > box.minX &&
    bx < box.maxX &&
    by + 1 > box.minY &&
    by < box.maxY &&
    bz + 1 > box.minZ &&
    bz < box.maxZ
  );
}
