import { describe, expect, test } from 'bun:test';
import { Block } from '../src/game/blocks';
import { blockIntersectsAabb, raycastVoxel, type BlockSource } from '../src/game/raycast';

function blockSource(blocks: Record<string, number>): BlockSource {
  return {
    getBlock: (x, y, z) => blocks[`${x},${y},${z}`] ?? Block.Air,
  };
}

describe('raycastVoxel', () => {
  test('hits a block along +X with the correct face normal and distance', () => {
    const source = blockSource({ '4,0,0': Block.Stone });
    const hit = raycastVoxel(source, { x: 0.5, y: 0.5, z: 0.5 }, { x: 1, y: 0, z: 0 }, 6);
    expect(hit).toEqual({
      x: 4,
      y: 0,
      z: 0,
      block: Block.Stone,
      nx: -1,
      ny: 0,
      nz: 0,
      distance: 3.5,
    });
  });

  test('hits a floor block straight below with an upward normal', () => {
    const source = blockSource({ '2,2,2': Block.Grass });
    const hit = raycastVoxel(source, { x: 2.5, y: 5.5, z: 2.5 }, { x: 0, y: -1, z: 0 }, 10);
    expect(hit).not.toBeNull();
    expect(hit?.x).toBe(2);
    expect(hit?.y).toBe(2);
    expect(hit?.z).toBe(2);
    expect(hit?.nx).toBe(0);
    expect(hit?.ny).toBe(1);
    expect(hit?.nz).toBe(0);
    expect(hit?.distance).toBeCloseTo(2.5, 6);
  });

  test('handles fractional look directions and returns the nearest block', () => {
    const source = blockSource({ '3,0,0': Block.Dirt, '5,0,0': Block.Stone });
    const hit = raycastVoxel(source, { x: 0.5, y: 0.5, z: 0.5 }, { x: 2, y: 0.001, z: 0 }, 12);
    expect(hit?.x).toBe(3);
    expect(hit?.block).toBe(Block.Dirt);
    expect(hit?.nx).toBe(-1);
  });

  test('ignores water and plants according to options', () => {
    const source = blockSource({
      '2,0,0': Block.Water,
      '3,0,0': Block.TallGrass,
      '4,0,0': Block.Sand,
    });
    const origin = { x: 0.5, y: 0.5, z: 0.5 };
    const dir = { x: 1, y: 0, z: 0 };

    expect(raycastVoxel(source, origin, dir, 6)?.x).toBe(3);
    expect(raycastVoxel(source, origin, dir, 6, { skipLiquid: true, skipPlants: true })?.x).toBe(4);
    expect(raycastVoxel(source, origin, dir, 6, { skipLiquid: false })?.x).toBe(2);
  });

  test('returns the starting block with a zero normal when the eye is inside it', () => {
    const source = blockSource({ '1,2,3': Block.Leaves });
    const hit = raycastVoxel(source, { x: 1.5, y: 2.5, z: 3.5 }, { x: 1, y: 0, z: 0 }, 6);
    expect(hit).toEqual({
      x: 1,
      y: 2,
      z: 3,
      block: Block.Leaves,
      nx: 0,
      ny: 0,
      nz: 0,
      distance: 0,
    });
  });

  test('misses beyond max distance and with degenerate directions', () => {
    const source = blockSource({ '8,0,0': Block.Stone });
    const origin = { x: 0.5, y: 0.5, z: 0.5 };
    const dir = { x: 1, y: 0, z: 0 };
    expect(raycastVoxel(source, origin, dir, 7.4)).toBeNull();
    expect(raycastVoxel(source, origin, dir, 8)).not.toBeNull();
    expect(raycastVoxel(source, origin, { x: 0, y: 0, z: 0 }, 8)).toBeNull();
  });
});

describe('blockIntersectsAabb', () => {
  const playerBox = {
    minX: 0.5 - 0.3,
    maxX: 0.5 + 0.3,
    minY: 1,
    maxY: 1 + 1.8,
    minZ: 0.5 - 0.3,
    maxZ: 0.5 + 0.3,
  };

  test('detects blocks overlapping the player feet and head', () => {
    expect(blockIntersectsAabb(0, 1, 0, playerBox)).toBe(true);
    expect(blockIntersectsAabb(0, 2, 0, playerBox)).toBe(true);
  });

  test('rejects blocks beside, below and above the player', () => {
    expect(blockIntersectsAabb(1, 1, 0, playerBox)).toBe(false);
    expect(blockIntersectsAabb(-1, 1, 0, playerBox)).toBe(false);
    expect(blockIntersectsAabb(0, 0, 0, playerBox)).toBe(false);
    expect(blockIntersectsAabb(0, 3, 0, playerBox)).toBe(false);
    expect(blockIntersectsAabb(0, 1, 1, playerBox)).toBe(false);
    expect(blockIntersectsAabb(0, 1, -1, playerBox)).toBe(false);
  });
});
