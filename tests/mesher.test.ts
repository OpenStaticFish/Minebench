import { describe, expect, test } from 'bun:test';
import { Block, isOpaqueBlock } from '../src/game/blocks';
import { DEFAULT_SEED, WORLD_HEIGHT } from '../src/game/constants';
import { buildChunkGeometries } from '../src/game/mesher';
import { World } from '../src/game/world';

function vertexCount(geometry: { getAttribute(name: string): { count: number } } | null): number {
  return geometry ? geometry.getAttribute('position').count : 0;
}

function indexCount(geometry: { getIndex(): { count: number } | null } | null): number {
  return geometry ? (geometry.getIndex()?.count ?? 0) : 0;
}

describe('chunk mesher', () => {
  test('a lone block in open air emits exactly six faces', () => {
    const world = new World(DEFAULT_SEED);
    const cx = 0;
    const cz = 0;
    const x = 8;
    const y = 85;
    const z = 8;
    expect(world.getBlock(x, y, z)).toBe(Block.Air);

    const before = buildChunkGeometries(world, cx, cz);
    const beforeVerts = vertexCount(before.opaque);
    const beforeIndices = indexCount(before.opaque);

    world.setBlock(x, y, z, Block.Stone);
    const after = buildChunkGeometries(world, cx, cz);
    expect(vertexCount(after.opaque)).toBe(beforeVerts + 24);
    expect(indexCount(after.opaque)).toBe(beforeIndices + 36);

    // Vertex attributes are consistent and non-degenerate.
    const positions = after.opaque?.getAttribute('position');
    const normals = after.opaque?.getAttribute('normal');
    const uvs = after.opaque?.getAttribute('uv');
    const colors = after.opaque?.getAttribute('color');
    expect(positions?.count).toBe(vertexCount(after.opaque));
    expect(normals?.count).toBe(positions?.count ?? -1);
    expect(uvs?.count).toBe(positions?.count ?? -1);
    expect(colors?.count).toBe(positions?.count ?? -1);

    // Cleanup GPU-style resources (plain JS objects under Bun).
    for (const g of [before.opaque, before.cutout, before.water, after.opaque, after.cutout, after.water]) {
      g?.dispose();
    }
  });

  test('an adjacent solid block culls the shared face', () => {
    const world = new World(DEFAULT_SEED);
    const cx = 0;
    const cz = 0;
    const x = 8;
    const y = 85;
    const z = 8;
    world.setBlock(x, y, z, Block.Stone);
    const single = buildChunkGeometries(world, cx, cz);
    const singleVerts = vertexCount(single.opaque);

    world.setBlock(x + 1, y, z, Block.Stone);
    const pair = buildChunkGeometries(world, cx, cz);
    // Second block shows 5 faces (+20) while the first loses one (-4).
    expect(vertexCount(pair.opaque)).toBe(singleVerts + 16);
    expect(indexCount(pair.opaque)).toBe(indexCount(single.opaque) + 24);
    for (const g of [single.opaque, single.cutout, single.water, pair.opaque, pair.cutout, pair.water]) {
      g?.dispose();
    }
  });

  test('breaking a fully buried block exposes all six neighbouring faces', () => {
    const world = new World(DEFAULT_SEED);
    const cx = 0;
    const cz = 0;
    let target: { x: number; y: number; z: number } | null = null;
    for (let y = 20; y < 45 && !target; y++) {
      for (let lz = 2; lz < 14 && !target; lz++) {
        for (let lx = 2; lx < 14 && !target; lx++) {
          const wx = cx * 16 + lx;
          const wz = cz * 16 + lz;
          const solid = isOpaqueBlock(world.getBlock(wx, y, wz));
          if (!solid) continue;
          const enclosed =
            isOpaqueBlock(world.getBlock(wx + 1, y, wz)) &&
            isOpaqueBlock(world.getBlock(wx - 1, y, wz)) &&
            isOpaqueBlock(world.getBlock(wx, y + 1, wz)) &&
            isOpaqueBlock(world.getBlock(wx, y - 1, wz)) &&
            isOpaqueBlock(world.getBlock(wx, y, wz + 1)) &&
            isOpaqueBlock(world.getBlock(wx, y, wz - 1));
          if (enclosed) target = { x: wx, y, z: wz };
        }
      }
    }
    expect(target).not.toBeNull();
    if (!target || target.y >= WORLD_HEIGHT) return;

    const before = buildChunkGeometries(world, cx, cz);
    const beforeVerts = vertexCount(before.opaque);
    world.setBlock(target.x, target.y, target.z, Block.Air);
    const after = buildChunkGeometries(world, cx, cz);
    expect(vertexCount(after.opaque)).toBe(beforeVerts + 24);
    expect(indexCount(after.opaque)).toBe(indexCount(before.opaque) + 36);
    for (const g of [before.opaque, before.cutout, before.water, after.opaque, after.cutout, after.water]) {
      g?.dispose();
    }
  });

  test('water, plants and terrain land in separate geometry streams', () => {
    const world = new World(DEFAULT_SEED);
    const waterChunk = buildChunkGeometries(world, -4, -6);
    expect(vertexCount(waterChunk.opaque)).toBeGreaterThan(0);
    expect(vertexCount(waterChunk.water)).toBeGreaterThan(0);
    expect(indexCount(waterChunk.water)).toBeGreaterThan(0);
    for (const g of [waterChunk.opaque, waterChunk.cutout, waterChunk.water]) g?.dispose();

    const meadowChunk = buildChunkGeometries(world, -6, -6);
    expect(vertexCount(meadowChunk.opaque)).toBeGreaterThan(0);
    expect(vertexCount(meadowChunk.cutout)).toBeGreaterThan(0);
    // Crossed-quad plants emit 8 vertices per plant (two quads).
    expect(vertexCount(meadowChunk.cutout) % 8).toBe(0);
    for (const g of [meadowChunk.opaque, meadowChunk.cutout, meadowChunk.water]) g?.dispose();
  });
});
