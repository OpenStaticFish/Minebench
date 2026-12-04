import { describe, expect, test } from 'bun:test';
import { CHUNK_VOLUME, SEA_LEVEL, WORLD_HEIGHT } from '../src/game/config';
import { Block } from '../src/world/blocks';
import { Biome, TerrainGenerator } from '../src/world/terrain';
import { findSpawn, scoreView } from '../src/world/spawn';

const SEED = 'loamlight';
const chunk = (): Uint8Array => new Uint8Array(CHUNK_VOLUME);

describe('terrain generator', () => {
  test('the same seed always generates the same chunk', () => {
    const a = chunk();
    const b = chunk();
    new TerrainGenerator(SEED).generateChunk(3, -2, a);
    new TerrainGenerator(SEED).generateChunk(3, -2, b);
    expect(a).toEqual(b);
  });

  test('a different seed generates a different chunk', () => {
    const a = chunk();
    const b = chunk();
    new TerrainGenerator(SEED).generateChunk(0, 0, a);
    new TerrainGenerator('another seed').generateChunk(0, 0, b);
    let different = 0;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) different++;
    expect(different).toBeGreaterThan(1000);
  });

  test('chunk generation does not depend on the order chunks are generated in', () => {
    const first = chunk();
    const second = chunk();
    const terrain = new TerrainGenerator(SEED);
    terrain.generateChunk(0, 0, first);
    terrain.generateChunk(5, 5, chunk());
    terrain.generateChunk(-1, 0, chunk());
    terrain.generateChunk(0, 0, second);
    expect(second).toEqual(first);
  });

  test('heights stay inside the world', () => {
    const terrain = new TerrainGenerator(SEED);
    for (let i = 0; i < 4000; i++) {
      const h = terrain.heightAt(i * 7 - 9000, i * 13 + 4000);
      expect(h).toBeGreaterThanOrEqual(3);
      expect(h).toBeLessThanOrEqual(WORLD_HEIGHT - 4);
    }
  });

  test('the bottom layer is unbreakable slate and water only fills below sea level', () => {
    const blocks = chunk();
    new TerrainGenerator(SEED).generateChunk(0, 0, blocks);
    let water = 0;
    for (let z = 0; z < 16; z++) {
      for (let x = 0; x < 16; x++) {
        expect(blocks[x + (z << 4)]).toBe(Block.Slate);
        for (let y = 0; y < WORLD_HEIGHT; y++) {
          const id = blocks[(y << 8) | (z << 4) | x];
          if (id === Block.Water) {
            water++;
            expect(y).toBeLessThan(SEA_LEVEL);
          }
        }
      }
    }
    // The default seed has open water near the origin.
    expect(water).toBeGreaterThan(0);
  });

  test('the surface around the origin mixes several biomes', () => {
    const terrain = new TerrainGenerator(SEED);
    const seen = new Set<Biome>();
    for (let z = -256; z < 256; z += 8) {
      for (let x = -256; x < 256; x += 8) {
        seen.add(terrain.biomeAt(x, z, terrain.heightAt(x, z)));
      }
    }
    expect(seen.has(Biome.Ocean)).toBe(true);
    expect(seen.has(Biome.Beach)).toBe(true);
    expect(seen.size).toBeGreaterThanOrEqual(5);
  });

  test('caves carve pockets below the surface', () => {
    const terrain = new TerrainGenerator(SEED);
    let carved = 0;
    for (let cz = -3; cz <= 3; cz++) {
      for (let cx = -3; cx <= 3; cx++) {
        const blocks = chunk();
        terrain.generateChunk(cx, cz, blocks);
        for (let z = 0; z < 16; z++) {
          for (let x = 0; x < 16; x++) {
            const wx = cx * 16 + x;
            const wz = cz * 16 + z;
            const surface = terrain.heightAt(wx, wz);
            for (let y = 2; y < surface - 4; y++) {
              if (blocks[(y << 8) | (z << 4) | x] === Block.Air) carved++;
            }
          }
        }
      }
    }
    expect(carved).toBeGreaterThan(500);
  });

  test('trees that straddle a chunk border are generated on both sides', () => {
    const terrain = new TerrainGenerator(SEED);
    // Find an oak whose trunk stands in the last two columns of a chunk.
    let tree = null;
    for (let cellZ = -60; cellZ <= 60 && !tree; cellZ++) {
      for (let cellX = -60; cellX <= 60 && !tree; cellX++) {
        const candidate = terrain.treeInCell(cellX, cellZ);
        if (candidate && candidate.kind === 0 && candidate.x % 16 >= 14 && candidate.z % 16 >= 2 && candidate.z % 16 <= 13) {
          tree = candidate;
        }
      }
    }
    expect(tree).not.toBeNull();
    if (!tree) return;
    const cx = Math.floor(tree.x / 16);
    const cz = Math.floor(tree.z / 16);
    const own = chunk();
    const next = chunk();
    terrain.generateChunk(cx, cz, own);
    terrain.generateChunk(cx + 1, cz, next);
    const at = (blocks: Uint8Array, wx: number, y: number, wz: number): number =>
      blocks[(y << 8) | ((wz & 15) << 4) | (wx & 15)];
    // The trunk is in the first chunk; the canopy reaches into the next one.
    expect(at(own, tree.x, tree.base, tree.z)).toBe(Block.Log);
    const canopyY = tree.base + tree.trunk - 2;
    const nextColumn = tree.x + (16 - (tree.x % 16));
    expect(at(next, nextColumn, canopyY, tree.z)).toBe(Block.Leaves);
    expect(at(own, tree.x - 1, canopyY, tree.z)).toBe(Block.Leaves);
  });
});

describe('spawn selection', () => {
  test('is deterministic and lands on dry, intact ground', () => {
    const terrain = new TerrainGenerator(SEED);
    const a = findSpawn(terrain);
    const b = findSpawn(new TerrainGenerator(SEED));
    expect(a).toEqual(b);
    expect(a.y).toBeGreaterThan(SEA_LEVEL + 1);
    const x = Math.floor(a.x);
    const z = Math.floor(a.z);
    const h = terrain.heightAt(x, z);
    expect(a.y).toBe(h + 1);
    expect(terrain.isCarved(x, h, z, false)).toBe(false);
  });

  test('the chosen view scores well and beats the opposite heading', () => {
    const terrain = new TerrainGenerator(SEED);
    const spawn = findSpawn(terrain);
    const x = Math.floor(spawn.x);
    const z = Math.floor(spawn.z);
    const h = terrain.heightAt(x, z);
    const chosen = scoreView(terrain, x, z, h, spawn.yaw);
    expect(chosen.total).toBeGreaterThan(5);
    expect(chosen.blocked).toBe(0);
    expect(chosen.obstructed).toBe(0);
    expect(chosen.water).toBeGreaterThan(0);
    expect(chosen.total).toBeGreaterThan(scoreView(terrain, x, z, h, spawn.yaw + Math.PI).total);
  });
});
