import { describe, expect, test } from 'bun:test';
import { Block } from '../src/game/blocks';
import { CHUNK_SIZE, DEFAULT_SEED, SEA_LEVEL, WORLD_HEIGHT } from '../src/game/constants';
import {
  chunkIndex,
  columnInfo,
  generateChunkBlocks,
  isCarvedAt,
  surfaceYAt,
  treeInCell,
  type BiomeId,
} from '../src/game/terrain';

const SEED = DEFAULT_SEED;

function countBlocks(cx: number, cz: number): Map<number, number> {
  const blocks = generateChunkBlocks(SEED, cx, cz);
  const counts = new Map<number, number>();
  for (const id of blocks) counts.set(id, (counts.get(id) ?? 0) + 1);
  return counts;
}

describe('terrain columns', () => {
  test('columnInfo is deterministic and respects world bounds', () => {
    for (const [x, z] of [
      [0, 0],
      [78, -38],
      [-41, 17],
      [123, 9],
    ] as const) {
      const first = columnInfo(SEED, x, z);
      const second = columnInfo(SEED, x, z);
      expect(first).toEqual(second);
      expect(first.surface).toBeGreaterThanOrEqual(3);
      expect(first.surface).toBeLessThanOrEqual(WORLD_HEIGHT - 12);
      expect(Number.isInteger(first.surface)).toBe(true);
    }
  });

  test('surfaceYAt floors fractional coordinates and matches columnInfo', () => {
    expect(surfaceYAt(SEED, 78.9, -37.1)).toBe(columnInfo(SEED, 78, -38).surface);
    expect(surfaceYAt(SEED, -0.2, 0.2)).toBe(columnInfo(SEED, -1, 0).surface);
  });

  test('biome mix includes every biome in the shared world', () => {
    const seen = new Set<BiomeId>();
    for (let z = -120; z <= 120; z += 7) {
      for (let x = -120; x <= 120; x += 7) {
        seen.add(columnInfo(SEED, x, z).biome);
      }
    }
    for (const biome of ['meadow', 'woodland', 'highlands', 'dunes', 'shore', 'tidewater']) {
      expect(seen.has(biome as BiomeId)).toBe(true);
    }
  });

  test('column classification keeps coast, sea and highlands consistent', () => {
    for (let z = -80; z <= 80; z += 11) {
      for (let x = -80; x <= 80; x += 11) {
        const info = columnInfo(SEED, x, z);
        if (info.biome === 'tidewater') expect(info.surface).toBeLessThan(SEA_LEVEL - 1 + 1);
        if (info.biome === 'shore') {
          expect(info.surface).toBeGreaterThanOrEqual(SEA_LEVEL - 1);
          expect(info.surface).toBeLessThanOrEqual(SEA_LEVEL + 1);
        }
        if (info.biome === 'highlands') {
          expect(info.surface >= 52 || (info.mountain > 0.55 && info.surface >= 47)).toBe(true);
        }
      }
    }
  });
});

describe('chunk generation', () => {
  test('chunk output is deterministic and independent of generation order', () => {
    const a = generateChunkBlocks(SEED, 4, -3);
    const b = generateChunkBlocks(SEED, 4, -3);
    expect(a.length).toBe(CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT);
    expect(Array.from(a)).toEqual(Array.from(b));

    // Generate neighbours in opposite orders; shared chunk must be identical.
    generateChunkBlocks(SEED, 3, -3);
    generateChunkBlocks(SEED, 4, -2);
    const afterA = generateChunkBlocks(SEED, 4, -3);
    generateChunkBlocks(SEED, 4, -2);
    generateChunkBlocks(SEED, 3, -3);
    const afterB = generateChunkBlocks(SEED, 4, -3);
    expect(Array.from(afterA)).toEqual(Array.from(afterB));
    expect(Array.from(afterA)).toEqual(Array.from(a));
  });

  test('a different seed produces different terrain', () => {
    const a = generateChunkBlocks(SEED, 4, -3);
    const b = generateChunkBlocks(SEED + 1, 4, -3);
    expect(Array.from(a)).not.toEqual(Array.from(b));
  });

  test('bedrock floor exists in every column and nothing exceeds world height', () => {
    const blocks = generateChunkBlocks(SEED, 0, 0);
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        expect(blocks[chunkIndex(lx, 0, lz)]).toBe(Block.Bedrock);
        expect(blocks[chunkIndex(lx, WORLD_HEIGHT - 1, lz)]).toBe(Block.Air);
      }
    }
  });

  test('water fills low columns up to sea level and never above it', () => {
    let checkedLowColumn = false;
    for (let cz = -3; cz <= 3; cz++) {
      for (let cx = -3; cx <= 3; cx++) {
        const blocks = generateChunkBlocks(SEED, cx, cz);
        for (let lz = 0; lz < CHUNK_SIZE; lz++) {
          for (let lx = 0; lx < CHUNK_SIZE; lx++) {
            const surface = columnInfo(SEED, cx * CHUNK_SIZE + lx, cz * CHUNK_SIZE + lz).surface;
            for (let y = SEA_LEVEL + 1; y < WORLD_HEIGHT; y++) {
              expect(blocks[chunkIndex(lx, y, lz)]).not.toBe(Block.Water);
            }
            if (surface < SEA_LEVEL - 2) {
              checkedLowColumn = true;
              const columnHasWater = (() => {
                for (let y = surface + 1; y <= SEA_LEVEL; y++) {
                  if (blocks[chunkIndex(lx, y, lz)] === Block.Water) return true;
                }
                return false;
              })();
              expect(columnHasWater).toBe(true);
            }
          }
        }
      }
    }
    expect(checkedLowColumn).toBe(true);
  });

  test('caves carve air pockets below the surface', () => {
    let carved = 0;
    for (let cz = -6; cz <= 6 && carved === 0; cz++) {
      for (let cx = -6; cx <= 6 && carved === 0; cx++) {
        const blocks = generateChunkBlocks(SEED, cx, cz);
        for (let lz = 0; lz < CHUNK_SIZE; lz++) {
          for (let lx = 0; lx < CHUNK_SIZE; lx++) {
            const wx = cx * CHUNK_SIZE + lx;
            const wz = cz * CHUNK_SIZE + lz;
            const surface = columnInfo(SEED, wx, wz).surface;
            for (let y = 3; y <= surface - 2; y++) {
              if (blocks[chunkIndex(lx, y, lz)] === Block.Air) {
                expect(isCarvedAt(SEED, wx, y, wz, surface)).toBe(true);
                carved++;
              }
            }
          }
        }
      }
    }
    expect(carved).toBeGreaterThan(50);
  });

  test('the default world contains trees, ground cover, snow and sunstone', () => {
    const totals = new Map<number, number>();
    const add = (counts: Map<number, number>) => {
      for (const [id, n] of counts) totals.set(id, (totals.get(id) ?? 0) + n);
    };
    for (let cz = -6; cz <= 6; cz++) {
      for (let cx = -6; cx <= 6; cx++) add(countBlocks(cx, cz));
    }
    add(countBlocks(7, 0)); // eastern mountains carry the snow caps.

    expect(totals.get(Block.Wood) ?? 0).toBeGreaterThan(0);
    expect(totals.get(Block.Leaves) ?? 0).toBeGreaterThan(0);
    expect(totals.get(Block.PineLeaves) ?? 0).toBeGreaterThan(0);
    expect(totals.get(Block.TallGrass) ?? 0).toBeGreaterThan(0);
    expect(totals.get(Block.EmberFlower) ?? 0).toBeGreaterThan(0);
    expect(totals.get(Block.Snow) ?? 0).toBeGreaterThan(0);
    expect(totals.get(Block.Sunstone) ?? 0).toBeGreaterThan(0);
    expect(totals.get(Block.Water) ?? 0).toBeGreaterThan(0);
  });

  test('highland trees respect the alpine treeline and coast rules', () => {
    let trees = 0;
    for (let gz = -30; gz <= 30; gz++) {
      for (let gx = -30; gx <= 30; gx++) {
        const tree = treeInCell(SEED, gx, gz);
        if (!tree) continue;
        trees++;
        const info = columnInfo(SEED, tree.x, tree.z);
        expect(info.surface).toBeGreaterThan(SEA_LEVEL + 2);
        expect(info.biome).not.toBe('shore');
        expect(info.biome).not.toBe('dunes');
        expect(info.biome).not.toBe('tidewater');
        if (info.biome === 'highlands') expect(info.surface).toBeLessThanOrEqual(58);
        expect(tree.topY).toBeGreaterThan(tree.surface);
      }
    }
    expect(trees).toBeGreaterThan(50);
  });
});
