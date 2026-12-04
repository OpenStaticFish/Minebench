import { describe, expect, test } from 'bun:test';
import { Block } from '../src/world/blocks';
import { World, blockIndex, chunkKey, parseEdits, serializeEdits } from '../src/world/world';
import { functionWorld, loadAround } from './helpers';

const stone = (_x: number, y: number, _z: number): number => (y <= 10 ? Block.Stone : Block.Air);

describe('world data', () => {
  test('chunk keys are unique and block indices wrap inside a chunk', () => {
    expect(chunkKey(0, 0)).not.toBe(chunkKey(0, 1));
    expect(chunkKey(-1, -1)).not.toBe(chunkKey(1, 1));
    expect(blockIndex(-1, 3, -1)).toBe(blockIndex(15, 3, 15));
  });

  test('reads and writes individual blocks', () => {
    const world = functionWorld(stone);
    expect(world.getBlock(4, 10, 4)).toBe(Block.Stone);
    expect(world.getBlock(4, 11, 4)).toBe(Block.Air);
    expect(world.getBlock(4, -1, 4)).toBe(0);
    expect(world.getBlock(4, 96, 4)).toBe(0);

    expect(world.setBlock(4, 11, 4, Block.Planks)).toBe(true);
    expect(world.getBlock(4, 11, 4)).toBe(Block.Planks);
    // Setting the same value again is not a change.
    expect(world.setBlock(4, 11, 4, Block.Planks)).toBe(false);
    // Out of range vertically, or in a chunk that is not loaded.
    expect(world.setBlock(4, 96, 4, Block.Planks)).toBe(false);
    expect(world.setBlock(5000, 11, 4, Block.Planks)).toBe(false);
  });

  test('an edited chunk is remeshed immediately, without waiting for the budget', () => {
    const world = functionWorld(stone);
    const remeshed: number[] = [];
    world.setBlock(4, 11, 4, Block.Planks);
    // Budget 0: only the urgent remesh may run.
    world.step(0, 0, 1, 0, (chunk) => remeshed.push(chunk.cx));
    expect(remeshed).toEqual([0]);
  });

  test('editing a block on a chunk edge also remeshes the neighbour', () => {
    const world = functionWorld(stone);
    const remeshed: number[] = [];
    world.setBlock(15, 11, 4, Block.Planks);
    world.step(0, 0, 1, 0, (chunk) => remeshed.push(chunk.cx));
    expect(remeshed.sort()).toEqual([0, 1]);
  });

  test('edits survive a chunk being unloaded and generated again', () => {
    const world = functionWorld(stone);
    world.setBlock(4, 11, 4, Block.Brick);
    world.setBlock(9, 12, 9, Block.Glass);
    // Walk far away: the original chunks are dropped.
    loadAround(world, 100_000, 100_000, 1);
    expect(world.getChunk(0, 0)).toBeUndefined();
    // Walk back: the generator runs again and the edits are re-applied.
    loadAround(world, 0, 0, 1);
    expect(world.getBlock(4, 11, 4)).toBe(Block.Brick);
    expect(world.getBlock(9, 12, 9)).toBe(Block.Glass);
  });

  test('edits round-trip through storage', () => {
    const world = functionWorld(stone);
    world.setBlock(1, 11, 2, Block.Brick);
    world.setBlock(20, 12, 3, Block.Water);
    const json = serializeEdits(world.exportEdits());
    const restored = new World(world.generator, parseEdits(json));
    loadAround(restored, 0, 0, 1);
    expect(restored.getBlock(1, 11, 2)).toBe(Block.Brick);
    expect(restored.getBlock(20, 12, 3)).toBe(Block.Water);
    expect(restored.getBlock(3, 11, 3)).toBe(Block.Air);
  });

  test('missing or corrupt edit data loads as an empty world', () => {
    expect(parseEdits(null).size).toBe(0);
    expect(parseEdits('not json').size).toBe(0);
    expect(parseEdits('{"v":1,"chunks":"nope"}').size).toBe(0);
  });

  test('the loader fills the view radius and reports what is still missing', () => {
    const world = new World({
      generateChunk(_cx, _cz, blocks) {
        blocks.fill(Block.Stone);
      },
    });
    const radius = 2;
    expect(world.pendingAround(0, 0, radius)).toBe(World.circleSize(radius));
    // A zero budget must still make progress on the first chunk.
    world.step(0, 0, radius, 0, (chunk) => {
      chunk.meshed = true;
    });
    expect(world.chunks.size).toBe(1);
    loadAround(world, 0, 0, radius);
    expect(world.pendingAround(0, 0, radius)).toBe(0);
    // One ring beyond the radius exists so every visible chunk has neighbours.
    expect(world.getChunk(radius + 1, 0)).toBeDefined();
    expect(world.getChunk(radius + 2, 0)).toBeUndefined();
  });
});
