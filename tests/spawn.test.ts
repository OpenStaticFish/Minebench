import { describe, expect, test } from 'bun:test';
import { Block } from '../src/game/blocks';
import { DEFAULT_SEED, EYE_HEIGHT } from '../src/game/constants';
import { raycastVoxel } from '../src/game/raycast';
import { findScenicSpawn } from '../src/game/spawn';
import { columnInfo } from '../src/game/terrain';
import { World } from '../src/game/world';

describe('scenic spawn', () => {
  const spawn = findScenicSpawn(DEFAULT_SEED);
  const world = new World(DEFAULT_SEED);

  test('is deterministic for the default seed', () => {
    expect(findScenicSpawn(DEFAULT_SEED)).toEqual(spawn);
  });

  test('picks a highland viewpoint with sensible orientation', () => {
    const info = columnInfo(DEFAULT_SEED, spawn.x, spawn.z);
    expect(spawn.biome).toBe('highlands');
    expect(info.biome).toBe('highlands');
    expect(spawn.y).toBe(info.surface + 1);
    expect(spawn.pitch).toBeLessThan(0);
    expect(spawn.pitch).toBeGreaterThan(-0.5);
    expect(Math.hypot(spawn.forwardX, spawn.forwardZ)).toBeCloseTo(1, 6);
    expect(spawn.forwardX).toBeCloseTo(-Math.sin(spawn.yaw), 6);
    expect(spawn.forwardZ).toBeCloseTo(-Math.cos(spawn.yaw), 6);
  });

  test('player feet and head cells are clear and stand on solid ground', () => {
    expect(world.getBlock(spawn.x, spawn.y - 1, spawn.z)).not.toBe(Block.Air);
    expect(world.getBlock(spawn.x, spawn.y, spawn.z)).toBe(Block.Air);
    expect(world.getBlock(spawn.x, spawn.y + 1, spawn.z)).toBe(Block.Air);
    expect(world.getBlock(spawn.x, spawn.y + 2, spawn.z)).toBe(Block.Air);
  });

  test('the opening sight line is unobstructed', () => {
    const eye = { x: spawn.x + 0.5, y: spawn.y + EYE_HEIGHT, z: spawn.z + 0.5 };
    const cp = Math.cos(spawn.pitch);
    const dir = { x: spawn.forwardX * cp, y: Math.sin(spawn.pitch), z: spawn.forwardZ * cp };
    const hit = raycastVoxel(world, eye, dir, 40, { skipLiquid: true, skipPlants: true });
    expect(hit).toBeNull();
  });
});
