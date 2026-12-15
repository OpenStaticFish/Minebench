import { describe, expect, test } from 'bun:test';
import { Block, type BlockId } from '../src/game/blocks';
import { CHUNK_SIZE, DEFAULT_SEED, WORLD_HEIGHT } from '../src/game/constants';
import { chunkCoordsFromKey } from '../src/game/world';
import { World } from '../src/game/world';

describe('World', () => {
  test('generates deterministic chunks on demand', () => {
    const a = new World(DEFAULT_SEED);
    const b = new World(DEFAULT_SEED);
    for (const [x, y, z] of [
      [0, 40, 0],
      [78, 60, -38],
      [-37, 20, 51],
      [12, 80, -71],
    ] as const) {
      expect(a.getBlock(x, y, z)).toBe(b.getBlock(x, y, z));
    }
    expect(a.getBlock(0, 0, 0)).toBe(Block.Bedrock);
    expect(a.getBlock(0, WORLD_HEIGHT, 0)).toBe(Block.Air);
    expect(a.getBlock(0, -5, 0)).toBe(Block.Bedrock);
  });

  test('edits survive chunk unload and pruning', () => {
    const world = new World(DEFAULT_SEED);
    const x = 5;
    const y = 70;
    const z = 5;
    expect(world.getBlock(x, y, z)).toBe(Block.Air);

    expect(world.setBlock(x, y, z, Block.Sunstone)).toBe(true);
    expect(world.getBlock(x, y, z)).toBe(Block.Sunstone);
    expect(world.editCount).toBe(1);

    expect(world.unloadChunk(0, 0)).toBe(true);
    expect(world.hasChunk(0, 0)).toBe(false);
    expect(world.getBlock(x, y, z)).toBe(Block.Sunstone);
    expect(world.editCount).toBe(1);

    // Move far away so the edited chunk is pruned from memory.
    world.setBlock(400, 60, 400, Block.Stone);
    const removed = world.pruneChunks(Math.floor(400 / CHUNK_SIZE), Math.floor(400 / CHUNK_SIZE), 2);
    expect(removed).toBeGreaterThan(0);
    expect(world.hasChunk(0, 0)).toBe(false);
    expect(world.getBlock(x, y, z)).toBe(Block.Sunstone);
    expect(world.editCount).toBe(2);
  });

  test('setBlock rejects no-ops and out-of-bounds heights', () => {
    const world = new World(DEFAULT_SEED);
    const existing = world.getBlock(8, 0, 8);
    expect(world.setBlock(8, 0, 8, existing as BlockId)).toBe(false);
    expect(world.editCount).toBe(0);

    expect(world.setBlock(8, 0, 8, Block.Air)).toBe(false); // y = 0 is bedrock layer
    expect(world.setBlock(8, WORLD_HEIGHT, 8, Block.Stone)).toBe(false);
    expect(world.setBlock(8, -1, 8, Block.Stone)).toBe(false);
    expect(world.editCount).toBe(0);
  });

  test('negative coordinates map to the right chunk and local index', () => {
    const world = new World(DEFAULT_SEED);
    // x=-1 -> chunk -1, local 15; z=-17 -> chunk -2, local 15.
    world.setBlock(-1, 80, -17, Block.Snow);
    expect(world.hasChunk(-1, -2)).toBe(true);
    expect(world.getBlock(-0.2, 80.4, -17.0)).toBe(Block.Snow);
    expect(world.getBlock(0, 80, -17)).toBe(Block.Air);
    expect(world.getBlock(-1, 80, -16)).toBe(Block.Air);
  });

  test('highestSolid finds the top terrain block', () => {
    const world = new World(DEFAULT_SEED);
    const top = world.highestSolid(78, -38);
    expect(top).toBeGreaterThanOrEqual(55);
    expect(world.isSolidAt(78, top, -38)).toBe(true);
    for (let y = top + 1; y < WORLD_HEIGHT; y++) {
      expect(world.isSolidAt(78, y, -38)).toBe(false);
    }
  });

  test('chunk key round-trips through coordinate encoding', () => {
    // Access the private encoding indirectly via prune bookkeeping.
    const world = new World(DEFAULT_SEED);
    world.getChunk(-3, 5);
    world.getChunk(2, -1);
    expect(world.loadedChunkCount).toBe(2);
    expect(world.peekChunk(-3, 5)).toBeInstanceOf(Uint8Array);
    expect(world.peekChunk(99, 99)).toBeUndefined();
    // Ensure the key helper used by pruneChunks agrees with negative chunks.
    const removed = world.pruneChunks(0, 0, 1);
    expect(removed).toBe(2);
    expect(world.loadedChunkCount).toBe(0);
    // chunkCoordsFromKey smoke check for a large positive key.
    const key = (2000003 * 4000001) + (2000005);
    expect(chunkCoordsFromKey(key)).toEqual({ cx: 3, cz: 5 });
  });
});
