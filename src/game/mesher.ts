import * as THREE from 'three';
import { CHUNK_SIZE, WORLD_HEIGHT } from './constants';
import {
  Block,
  isOpaqueBlock,
  tileForFace,
  type BlockId,
  type TileName,
} from './blocks';
import { chunkIndex } from './terrain';
import { uvForTile } from './textures';
import { hash3 } from './noise';
import type { World } from './world';

type Vec3Tuple = readonly [number, number, number];

interface FaceDef {
  readonly n: Vec3Tuple;
  readonly r: Vec3Tuple;
  readonly u: Vec3Tuple;
  readonly tileFace: 'top' | 'bottom' | 'side';
  readonly shade: number;
  readonly isBottom: boolean;
}

/**
 * Face orientation is derived from orthogonal axes R (screen right) and
 * U (screen up) where R x U = N, giving CCW winding from outside.
 * Corners are stored in CCW order: bottom-left, bottom-right, top-right, top-left.
 */
const FACES: readonly FaceDef[] = [
  { n: [0, 1, 0], r: [1, 0, 0], u: [0, 0, -1], tileFace: 'top', shade: 1.0, isBottom: false },
  { n: [0, -1, 0], r: [1, 0, 0], u: [0, 0, 1], tileFace: 'bottom', shade: 0.72, isBottom: true },
  { n: [1, 0, 0], r: [0, 0, -1], u: [0, 1, 0], tileFace: 'side', shade: 0.92, isBottom: false },
  { n: [-1, 0, 0], r: [0, 0, 1], u: [0, 1, 0], tileFace: 'side', shade: 0.86, isBottom: false },
  { n: [0, 0, 1], r: [1, 0, 0], u: [0, 1, 0], tileFace: 'side', shade: 0.97, isBottom: false },
  { n: [0, 0, -1], r: [-1, 0, 0], u: [0, 1, 0], tileFace: 'side', shade: 0.88, isBottom: false },
];

const CORNER_SIGNS: ReadonlyArray<readonly [number, number, number, number]> = [
  // sr, su, su (horizontal), sv (vertical; 0 = top, 1 = bottom)
  [-1, -1, 0, 1],
  [1, -1, 1, 1],
  [1, 1, 1, 0],
  [-1, 1, 0, 0],
];

const AO_LEVELS = [0.6, 0.75, 0.88, 1.0] as const;

interface MeshBuffers {
  positions: number[];
  normals: number[];
  uvs: number[];
  colors: number[];
  indices: number[];
  vertexCount: number;
}

function emptyBuffers(): MeshBuffers {
  return { positions: [], normals: [], uvs: [], colors: [], indices: [], vertexCount: 0 };
}

function finishGeometry(buf: MeshBuffers, computeBounds = true): THREE.BufferGeometry | null {
  if (buf.indices.length === 0) return null;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(buf.positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(buf.normals, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(buf.uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(buf.colors, 3));
  geometry.setIndex(buf.indices);
  if (computeBounds) geometry.computeBoundingSphere();
  return geometry;
}

export interface ChunkGeometries {
  readonly opaque: THREE.BufferGeometry | null;
  readonly cutout: THREE.BufferGeometry | null;
  readonly water: THREE.BufferGeometry | null;
}

type Sampler = (wx: number, wy: number, wz: number) => number;

/** Caches the 3x3 neighborhood of chunks for fast border/AO sampling. */
function makeSampler(world: World, cx: number, cz: number): Sampler {
  const neighborhood: Array<Uint8Array | undefined> = new Array(9);
  for (let oz = -1; oz <= 1; oz++) {
    for (let ox = -1; ox <= 1; ox++) {
      neighborhood[(oz + 1) * 3 + (ox + 1)] = world.getChunk(cx + ox, cz + oz);
    }
  }

  return (wx, wy, wz) => {
    if (wy < 0) return Block.Bedrock;
    if (wy >= WORLD_HEIGHT) return Block.Air;
    const rx = Math.floor(wx / CHUNK_SIZE) - cx;
    const rz = Math.floor(wz / CHUNK_SIZE) - cz;
    if (rx >= -1 && rx <= 1 && rz >= -1 && rz <= 1) {
      const chunk = neighborhood[(rz + 1) * 3 + (rx + 1)];
      if (!chunk) return Block.Air;
      const lx = wx - (cx + rx) * CHUNK_SIZE;
      const lz = wz - (cz + rz) * CHUNK_SIZE;
      return chunk[chunkIndex(lx, wy, lz)] ?? Block.Air;
    }
    return world.getBlock(wx, wy, wz);
  };
}

function emitOpaqueFace(
  buf: MeshBuffers,
  lx: number,
  y: number,
  lz: number,
  wx: number,
  wz: number,
  id: BlockId,
  face: FaceDef,
  sample: Sampler,
): void {
  const [nx, ny, nz] = face.n;
  const [rx, ry, rz] = face.r;
  const [ux, uy, uz] = face.u;
  const tile = uvForTile(tileForFace(id, face.tileFace));

  let tintR = 1;
  let tintG = 1;
  let tintB = 1;
  if (id === Block.Leaves || id === Block.PineLeaves) {
    // Gentle per-tree colour drift keeps canopies from looking flat.
    const variation = hash3(wx >> 1, 0, wz >> 1, 991);
    if (id === Block.PineLeaves) {
      const t = 0.88 + variation * 0.16;
      tintR = t * 0.93;
      tintG = t;
      tintB = t * 1.03;
    } else {
      const t = 0.88 + variation * 0.18;
      tintR = t * (1.0 + (variation - 0.5) * 0.06);
      tintG = t;
      tintB = t * (1.0 - (variation - 0.5) * 0.05);
    }
  } else if (id === Block.Sunstone) {
    tintR = 1.06;
    tintG = 1.03;
    tintB = 0.96;
  }

  const baseVertex = buf.vertexCount;
  const ao: number[] = [];

  for (let c = 0; c < 4; c++) {
    const corner = CORNER_SIGNS[c];
    if (!corner) continue;
    const [sr, su] = corner;
    const px = lx + 0.5 + nx * 0.5 + rx * 0.5 * sr + ux * 0.5 * su;
    const py = y + 0.5 + ny * 0.5 + ry * 0.5 * sr + uy * 0.5 * su;
    const pz = lz + 0.5 + nz * 0.5 + rz * 0.5 * sr + uz * 0.5 * su;

    // Ambient occlusion from the three blocks touching this corner on the
    // outer layer of the face.
    const bx = wx + nx;
    const by = y + ny;
    const bz = wz + nz;
    const side1 = isOpaqueBlock(sample(bx + rx * sr, by + ry * sr, bz + rz * sr)) ? 1 : 0;
    const side2 = isOpaqueBlock(sample(bx + ux * su, by + uy * su, bz + uz * su)) ? 1 : 0;
    const cornerOcc = isOpaqueBlock(
      sample(bx + rx * sr + ux * su, by + ry * sr + uy * su, bz + rz * sr + uz * su),
    )
      ? 1
      : 0;
    const level = side1 && side2 ? 0 : 3 - (side1 + side2 + cornerOcc);
    ao.push(level);
    const brightness = (AO_LEVELS[level] ?? 1) * face.shade;

    buf.positions.push(px, py, pz);
    buf.normals.push(nx, ny, nz);
    const uCoord = corner[2] === 0 ? tile.u0 : tile.u1;
    const vCoord = corner[3] === 0 ? tile.v0 : tile.v1;
    buf.uvs.push(uCoord, vCoord);
    buf.colors.push(brightness * tintR, brightness * tintG, brightness * tintB);
    buf.vertexCount++;
  }

  // Flip triangulation along the brighter diagonal to reduce AO banding.
  if ((ao[0] ?? 0) + (ao[2] ?? 0) > (ao[1] ?? 0) + (ao[3] ?? 0)) {
    buf.indices.push(baseVertex, baseVertex + 1, baseVertex + 3);
    buf.indices.push(baseVertex + 1, baseVertex + 2, baseVertex + 3);
  } else {
    buf.indices.push(baseVertex, baseVertex + 1, baseVertex + 2);
    buf.indices.push(baseVertex, baseVertex + 2, baseVertex + 3);
  }
}

function emitPlant(
  buf: MeshBuffers,
  lx: number,
  y: number,
  lz: number,
  wx: number,
  wz: number,
  id: BlockId,
): void {
  const tileName: TileName = id === Block.EmberFlower ? 'emberFlower' : 'tallGrass';
  const tile = uvForTile(tileName);
  const height = id === Block.EmberFlower ? 0.86 : 0.92;
  const inset = 0.1;
  const variation = 0.9 + hash3(wx, 0, wz, 733) * 0.16;

  const planes: ReadonlyArray<readonly [number, number, number, number]> = [
    // x0, z0, x1, z1 (two diagonal crossed quads)
    [inset, inset, 1 - inset, 1 - inset],
    [1 - inset, inset, inset, 1 - inset],
  ];

  for (const [x0, z0, x1, z1] of planes) {
    const base = buf.vertexCount;
    // Quad corners: bottom-left, bottom-right, top-right, top-left
    const verts: ReadonlyArray<readonly [number, number, number, number]> = [
      [lx + x0, y, lz + z0, 0],
      [lx + x1, y, lz + z1, 1],
      [lx + x1, y + height, lz + z1, 2],
      [lx + x0, y + height, lz + z0, 3],
    ];
    for (const [vx, vy, vz] of verts) {
      buf.positions.push(vx, vy, vz);
      buf.normals.push(0, 1, 0);
    }
    buf.uvs.push(tile.u0, tile.v1, tile.u1, tile.v1, tile.u1, tile.v0, tile.u0, tile.v0);
    for (let i = 0; i < 4; i++) {
      const b = i === 2 || i === 3 ? 1.0 : 0.86;
      buf.colors.push(b * variation, b * variation, b * variation);
    }
    buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    buf.vertexCount += 4;
  }
}

function emitWaterFace(
  buf: MeshBuffers,
  lx: number,
  y: number,
  lz: number,
  face: FaceDef,
  topHeight: number,
): void {
  const [nx, ny, nz] = face.n;
  const [rx, ry, rz] = face.r;
  const [ux, uy, uz] = face.u;
  const base = buf.vertexCount;

  for (let c = 0; c < 4; c++) {
    const corner = CORNER_SIGNS[c];
    if (!corner) continue;
    const [sr, su, suUv, svUv] = corner;
    let py = y + 0.5 + ny * 0.5 + ry * 0.5 * sr + uy * 0.5 * su;
    // Lower top vertices slightly so shorelines reveal a sliver of sand.
    if (py > y + 0.5) py = y + topHeight;
    const px = lx + 0.5 + nx * 0.5 + rx * 0.5 * sr + ux * 0.5 * su;
    const pz = lz + 0.5 + nz * 0.5 + rz * 0.5 * sr + uz * 0.5 * su;

    buf.positions.push(px, py, pz);
    buf.normals.push(nx, ny, nz);
    // Repeatable periodic water texture: plain 0..1 face UVs tile seamlessly.
    const uCoord = suUv === 0 ? 0 : 1;
    const vCoord = svUv === 0 ? 0 : 1;
    buf.uvs.push(uCoord, vCoord);
    const shade = ny > 0 ? 1.0 : 0.82;
    buf.colors.push(shade, shade, shade);
  }

  buf.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  buf.vertexCount += 4;
}

/**
 * Builds three merged geometry streams for a chunk:
 *  - opaque: solid terrain/canopy faces (visible faces only, AO baked)
 *  - cutout: crossed-quad plants with alpha-tested texture
 *  - water: translucent surface/side faces
 */
export function buildChunkGeometries(world: World, cx: number, cz: number): ChunkGeometries {
  const opaque = emptyBuffers();
  const cutout = emptyBuffers();
  const water = emptyBuffers();
  const sample = makeSampler(world, cx, cz);
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;
  const chunk = world.getChunk(cx, cz);

  for (let y = 0; y < WORLD_HEIGHT; y++) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const id = (chunk[chunkIndex(lx, y, lz)] ?? Block.Air) as BlockId;
        if (id === Block.Air) continue;
        const wx = baseX + lx;
        const wz = baseZ + lz;

        if (id === Block.Water) {
          const above = sample(wx, y + 1, wz);
          const topHeight = above === Block.Water ? 1 : 0.88;
          for (const face of FACES) {
            if (face.isBottom) continue;
            const [nx, ny, nz] = face.n;
            const neighbor = sample(wx + nx, y + ny, wz + nz);
            if (neighbor === Block.Water || isOpaqueBlock(neighbor)) continue;
            emitWaterFace(water, lx, y, lz, face, topHeight);
          }
          continue;
        }

        if (id === Block.TallGrass || id === Block.EmberFlower) {
          emitPlant(cutout, lx, y, lz, wx, wz, id);
          continue;
        }

        if (!isOpaqueBlock(id)) continue;

        for (const face of FACES) {
          const [nx, ny, nz] = face.n;
          const neighbor = sample(wx + nx, y + ny, wz + nz);
          if (isOpaqueBlock(neighbor)) continue;
          emitOpaqueFace(opaque, lx, y, lz, wx, wz, id, face, sample);
        }
      }
    }
  }

  return {
    opaque: finishGeometry(opaque),
    cutout: finishGeometry(cutout),
    water: finishGeometry(water),
  };
}
