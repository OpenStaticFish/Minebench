import { describe, expect, test } from 'bun:test';
import { Block } from '../src/world/blocks';
import { ChunkMesher, type MeshData } from '../src/world/mesher';
import { functionWorld } from './helpers';

const mesher = new ChunkMesher();
const quads = (data: MeshData | null): number => (data ? data.indices.length / 6 : 0);

/** One face: its four corners in 1/16 block units plus their light levels. */
interface Quad {
  x: number[];
  y: number[];
  z: number[];
  shades: number[];
}

/** Vertices are appended four at a time, in index order, so quads are contiguous. */
function quadsOf(data: MeshData): Quad[] {
  const out: Quad[] = [];
  for (let v = 0; v < data.positions.length / 3; v += 4) {
    const quad: Quad = { x: [], y: [], z: [], shades: [] };
    for (let k = 0; k < 4; k++) {
      quad.x.push(data.positions[(v + k) * 3]);
      quad.y.push(data.positions[(v + k) * 3 + 1]);
      quad.z.push(data.positions[(v + k) * 3 + 2]);
      quad.shades.push(data.shades[v + k]);
    }
    out.push(quad);
  }
  return out;
}

/** The single quad whose corners all sit at height `y` inside the given x/z span. */
function quadAt(data: MeshData, y: number, x0: number, x1: number, z0: number, z1: number): Quad {
  const match = quadsOf(data).find(
    (q) =>
      q.y.every((value) => value === y) &&
      Math.min(...q.x) === x0 &&
      Math.max(...q.x) === x1 &&
      Math.min(...q.z) === z0 &&
      Math.max(...q.z) === z1,
  );
  if (!match) throw new Error('quad not found');
  return match;
}

function meshOf(fn: (x: number, y: number, z: number) => number): { opaque: MeshData | null; water: MeshData | null } {
  const world = functionWorld(fn);
  const chunk = world.getChunk(0, 0);
  if (!chunk) throw new Error('chunk not loaded');
  return mesher.mesh(world, chunk);
}

describe('chunk mesher', () => {
  test('a single block emits six faces', () => {
    const mesh = meshOf((x, y, z) => (x === 4 && y === 5 && z === 4 ? Block.Stone : Block.Air));
    expect(quads(mesh.opaque)).toBe(6);
    expect(mesh.opaque?.positions.length).toBe(24 * 3);
    expect(quads(mesh.water)).toBe(0);
  });

  test('faces between two solid blocks are culled', () => {
    const mesh = meshOf((x, y, z) => (y === 5 && z === 4 && (x === 4 || x === 5) ? Block.Stone : Block.Air));
    expect(quads(mesh.opaque)).toBe(10);
  });

  test('a solid floor emits only its top faces', () => {
    const mesh = meshOf((_x, y, _z) => (y <= 5 ? Block.Stone : Block.Air));
    // 16 x 16 top faces; no sides (neighbours are solid) and no undersides.
    expect(quads(mesh.opaque)).toBe(256);
  });

  test('the underside of the world is never drawn', () => {
    const mesh = meshOf((x, y, z) => (y === 0 && x === 4 && z === 4 ? Block.Stone : Block.Air));
    expect(quads(mesh.opaque)).toBe(5);
  });

  test('chunk borders are culled against the neighbouring chunk', () => {
    const alone = meshOf((x, y, z) => (x === 15 && y === 5 && z === 4 ? Block.Stone : Block.Air));
    expect(quads(alone.opaque)).toBe(6);
    // With a block waiting in the next chunk, the shared face disappears.
    const joined = meshOf((x, y, z) => (y === 5 && z === 4 && (x === 15 || x === 16) ? Block.Stone : Block.Air));
    expect(quads(joined.opaque)).toBe(5);
  });

  test('leaves keep their inner faces but glass panes merge', () => {
    const leaves = meshOf((x, y, z) => (y === 5 && z === 4 && (x === 4 || x === 5) ? Block.Leaves : Block.Air));
    expect(quads(leaves.opaque)).toBe(12);
    const glass = meshOf((x, y, z) => (y === 5 && z === 4 && (x === 4 || x === 5) ? Block.Glass : Block.Air));
    expect(quads(glass.opaque)).toBe(10);
  });

  test('water goes to its own stream with a lowered surface', () => {
    const mesh = meshOf((x, y, z) => (x === 4 && z === 4 && (y === 5 || y === 6) ? Block.Water : Block.Air));
    // Top surface plus the four sides of each block and one underside; no
    // faces between the two blocks.
    expect(quads(mesh.water)).toBe(10);
    expect(quads(mesh.opaque)).toBe(0);
    let highest = 0;
    for (let i = 1; i < (mesh.water?.positions.length ?? 0); i += 3) highest = Math.max(highest, mesh.water!.positions[i]);
    // Block 6 ends at y = 7; the open surface sits 2/16 below that.
    expect(highest).toBe(7 * 16 - 2);
  });

  test('vertex data is well formed', () => {
    const mesh = meshOf((x, y, z) => (y === 5 && z === 4 && (x === 4 || x === 5) ? Block.Stone : Block.Air));
    const data = mesh.opaque!;
    const vertices = data.positions.length / 3;
    expect(data.uvs.length).toBe(vertices * 2);
    expect(data.layers.length).toBe(vertices);
    expect(data.shades.length).toBe(vertices);
    for (let v = 0; v < vertices; v++) {
      expect(data.positions[v * 3]).toBeGreaterThanOrEqual(0);
      expect(data.positions[v * 3]).toBeLessThanOrEqual(16 * 16);
      expect([8, 247]).toContain(data.uvs[v * 2]);
      expect([8, 247]).toContain(data.uvs[v * 2 + 1]);
      expect(data.layers[v]).toBeGreaterThan(0);
    }
    for (const index of data.indices) expect(index).toBeLessThan(vertices);
  });

  test('ambient occlusion darkens the corners that touch a raised block', () => {
    const mesh = meshOf((x, y, z) => (y <= 5 || (x === 6 && y === 6 && z === 5) ? Block.Stone : Block.Air));
    const data = mesh.opaque!;
    // Top face of the floor block at (5, 5, 5). The raised block at (6, 6, 5)
    // covers its +x edge, so the two corners on that edge must be darker.
    const shades = quadAt(data, 6 * 16, 5 * 16, 6 * 16, 5 * 16, 6 * 16).shades;
    expect(Math.min(...shades)).toBeLessThan(Math.max(...shades) - 30);
    // A face further away is unaffected.
    expect(quadAt(data, 6 * 16, 8 * 16, 9 * 16, 8 * 16, 9 * 16).shades.every((s) => s === 255)).toBe(true);
  });

  test('top faces are brighter than undersides', () => {
    const mesh = meshOf((x, y, z) => (x === 4 && y === 5 && z === 4 ? Block.Stone : Block.Air));
    const data = mesh.opaque!;
    const top = quadAt(data, 6 * 16, 4 * 16, 5 * 16, 4 * 16, 5 * 16).shades;
    const bottom = quadAt(data, 5 * 16, 4 * 16, 5 * 16, 4 * 16, 5 * 16).shades;
    expect(Math.max(...top)).toBe(255);
    expect(Math.max(...bottom)).toBeLessThan(255 * 0.6);
  });

  test('cells buried under the surface are darker than open ground', () => {
    // A sealed room 10+ blocks under a flat plain.
    const inRoom = (x: number, y: number, z: number): boolean => x >= 4 && x <= 6 && z >= 4 && z <= 6 && y >= 3 && y <= 5;
    const mesh = meshOf((x, y, z) => (inRoom(x, y, z) ? Block.Air : y <= 20 ? Block.Stone : Block.Air));
    const data = mesh.opaque!;
    let brightest = 0;
    for (let v = 0; v < data.positions.length / 3; v++) {
      const x = data.positions[v * 3] / 16;
      const y = data.positions[v * 3 + 1] / 16;
      const z = data.positions[v * 3 + 2] / 16;
      if (x >= 4 && x <= 7 && z >= 4 && z <= 7 && y <= 6) brightest = Math.max(brightest, data.shades[v]);
    }
    // Open ground tops out at 255; the room floor is fully shadowed.
    expect(brightest).toBeGreaterThan(0);
    expect(brightest).toBeLessThan(255 * 0.45);
  });
});
