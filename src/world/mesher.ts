/**
 * Chunk mesher.
 *
 * Turns one chunk into two vertex streams: opaque + alpha-tested geometry, and
 * translucent water. Only faces that touch a non-opaque neighbour are emitted,
 * so the surface of the world costs one quad per visible face rather than one
 * cube per block.
 *
 * Each emitted vertex carries a single `shade` byte that packs three things:
 *   - a fixed per-face term (a cheap stand-in for a sun direction),
 *   - ambient occlusion from the blocks around each corner,
 *   - a skylight estimate. Instead of propagating light, a column's highest
 *     solid block is treated as its "sky height": cells below it fade to dark
 *     over LIGHT_FALLOFF blocks and cells under leaves are dimmed. Averaging
 *     that over the four cells around a corner gives soft tree shadows and
 *     dark caves for the price of a few array reads.
 *
 * The mesher copies the chunk plus a one-block border of its neighbours into a
 * padded scratch buffer first, which removes every bounds check from the hot
 * loop. The scratch buffers are reused for every chunk.
 */
import { CHUNK_SIZE, POSITION_SCALE, WORLD_HEIGHT } from '../game/config';
import { Block, KIND, KIND_WATER, OCCLUDER, OPAQUE, TEX_BOTTOM, TEX_SIDE, TEX_TOP } from './blocks';
import type { Chunk } from './chunk';
import type { World } from './world';

const PW = CHUNK_SIZE + 2;
const PCOLS = PW * PW;
const PH = WORLD_HEIGHT + 2;
const S = POSITION_SCALE;

export interface MeshData {
  /** xyz in 1/POSITION_SCALE block units. */
  readonly positions: Int16Array;
  /** Normalised texture coordinates. */
  readonly uvs: Uint8Array;
  /** Texture array layer per vertex. */
  readonly layers: Uint8Array;
  /** Normalised light level per vertex. */
  readonly shades: Uint8Array;
  readonly indices: Uint16Array | Uint32Array;
}

export interface ChunkMeshData {
  readonly opaque: MeshData | null;
  readonly water: MeshData | null;
}

// Face indices. Only top and bottom need naming; the rest is positional.
const FACE_TOP = 0;
const FACE_BOTTOM = 1;

/** Corner offsets per face, counter-clockwise when seen from outside. */
const CORNERS: readonly (readonly (readonly [number, number, number])[])[] = [
  [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]],
  [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]],
  [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]],
  [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]],
  [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]],
  [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]],
];

const NORMALS: readonly (readonly [number, number, number])[] = [
  [0, 1, 0],
  [0, -1, 0],
  [1, 0, 0],
  [-1, 0, 0],
  [0, 0, 1],
  [0, 0, -1],
];

/** Sun sits towards +x / +z, so east and south faces are the bright ones. */
const FACE_SHADE = [1.0, 0.52, 0.84, 0.64, 0.74, 0.6];
const WATER_FACE_SHADE = [1.0, 0.6, 0.84, 0.84, 0.8, 0.8];
const AO_CURVE = [0.5, 0.68, 0.84, 1.0];
const MIN_LIGHT = 0.36;
const LIGHT_FALLOFF = 10;
const LEAF_SHADE = 0.72;
/** How far the open water surface sits below the top of its block (1/16). */
const WATER_DROP = 2;

/** Half-texel inset so nearest filtering never wraps across a tile edge. */
const UV_LO = 8;
const UV_HI = 247;
const CORNER_U = [UV_LO, UV_HI, UV_HI, UV_LO];
const CORNER_V = [UV_LO, UV_LO, UV_HI, UV_HI];

const delta = (dx: number, dy: number, dz: number): number => dy * PCOLS + dz * PW + dx;

const FACE_DELTA = new Int32Array(6);
const CORNER_X = new Uint8Array(24);
const CORNER_Y = new Uint8Array(24);
const CORNER_Z = new Uint8Array(24);
/** Padded-index offsets, per face corner, of the two edge neighbours and the diagonal one. */
const SIDE1 = new Int32Array(24);
const SIDE2 = new Int32Array(24);
const SIDE_C = new Int32Array(24);

for (let f = 0; f < 6; f++) {
  const n = NORMALS[f];
  FACE_DELTA[f] = delta(n[0], n[1], n[2]);
  const axis = n[0] !== 0 ? 0 : n[1] !== 0 ? 1 : 2;
  const t1 = (axis + 1) % 3;
  const t2 = (axis + 2) % 3;
  for (let k = 0; k < 4; k++) {
    const c = CORNERS[f][k];
    CORNER_X[f * 4 + k] = c[0];
    CORNER_Y[f * 4 + k] = c[1];
    CORNER_Z[f * 4 + k] = c[2];
    const s1 = [n[0], n[1], n[2]];
    const s2 = [n[0], n[1], n[2]];
    const sc = [n[0], n[1], n[2]];
    s1[t1] += c[t1] ? 1 : -1;
    s2[t2] += c[t2] ? 1 : -1;
    sc[t1] += c[t1] ? 1 : -1;
    sc[t2] += c[t2] ? 1 : -1;
    SIDE1[f * 4 + k] = delta(s1[0], s1[1], s1[2]);
    SIDE2[f * 4 + k] = delta(s2[0], s2[1], s2[2]);
    SIDE_C[f * 4 + k] = delta(sc[0], sc[1], sc[2]);
  }
}

/** Growable vertex/index buffers reused across chunks. */
class MeshBuilder {
  vertexCount = 0;
  indexCount = 0;
  private positions = new Int16Array(3 * 8192);
  private uvs = new Uint8Array(2 * 8192);
  private layers = new Uint8Array(8192);
  private shades = new Uint8Array(8192);
  private indices = new Uint32Array(6 * 2048);

  reset(): void {
    this.vertexCount = 0;
    this.indexCount = 0;
  }

  /** Make room for one more quad. */
  reserve(): void {
    if ((this.vertexCount + 4) * 3 <= this.positions.length) return;
    const capacity = (this.positions.length / 3) * 2;
    const positions = new Int16Array(capacity * 3);
    positions.set(this.positions);
    this.positions = positions;
    const uvs = new Uint8Array(capacity * 2);
    uvs.set(this.uvs);
    this.uvs = uvs;
    const layers = new Uint8Array(capacity);
    layers.set(this.layers);
    this.layers = layers;
    const shades = new Uint8Array(capacity);
    shades.set(this.shades);
    this.shades = shades;
    const indices = new Uint32Array(this.indices.length * 2);
    indices.set(this.indices);
    this.indices = indices;
  }

  /** Append a vertex; the four vertices of a quad are appended in corner order. */
  vertex(x: number, y: number, z: number, layer: number, shade: number): void {
    const v = this.vertexCount++;
    const p = v * 3;
    this.positions[p] = x;
    this.positions[p + 1] = y;
    this.positions[p + 2] = z;
    this.uvs[v * 2] = CORNER_U[v & 3];
    this.uvs[v * 2 + 1] = CORNER_V[v & 3];
    this.layers[v] = layer;
    this.shades[v] = shade;
  }

  /** Close the last four vertices into two triangles. */
  quadIndices(flip: boolean): void {
    const b = this.vertexCount - 4;
    const i = this.indexCount;
    const idx = this.indices;
    if (flip) {
      idx[i] = b + 1;
      idx[i + 1] = b + 2;
      idx[i + 2] = b + 3;
      idx[i + 3] = b + 1;
      idx[i + 4] = b + 3;
      idx[i + 5] = b;
    } else {
      idx[i] = b;
      idx[i + 1] = b + 1;
      idx[i + 2] = b + 2;
      idx[i + 3] = b;
      idx[i + 4] = b + 2;
      idx[i + 5] = b + 3;
    }
    this.indexCount = i + 6;
  }

  /** Copy out exactly-sized arrays, or null when nothing was emitted. */
  finish(): MeshData | null {
    const v = this.vertexCount;
    if (v === 0) return null;
    const indices =
      v <= 0xffff ? new Uint16Array(this.indices.subarray(0, this.indexCount)) : this.indices.slice(0, this.indexCount);
    return {
      positions: this.positions.slice(0, v * 3),
      uvs: this.uvs.slice(0, v * 2),
      layers: this.layers.slice(0, v),
      shades: this.shades.slice(0, v),
      indices,
    };
  }
}

export class ChunkMesher {
  private readonly pad = new Uint8Array(PCOLS * PH);
  private readonly solidTops = new Int16Array(PCOLS);
  private readonly leafTops = new Int16Array(PCOLS);
  private readonly opaque = new MeshBuilder();
  private readonly water = new MeshBuilder();
  private maxTop = 0;

  mesh(world: World, chunk: Chunk): ChunkMeshData {
    this.fillPadded(world, chunk);
    this.opaque.reset();
    this.water.reset();

    const pad = this.pad;
    const yEnd = Math.min(WORLD_HEIGHT - 1, chunk.maxY);
    for (let y = 0; y <= yEnd; y++) {
      for (let z = 0; z < CHUNK_SIZE; z++) {
        let p = (y + 1) * PCOLS + (z + 1) * PW + 1;
        for (let x = 0; x < CHUNK_SIZE; x++, p++) {
          const id = pad[p];
          if (id === Block.Air) continue;
          if (KIND[id] === KIND_WATER) {
            this.emitWater(p, x, y, z);
            continue;
          }
          for (let f = 0; f < 6; f++) {
            const front = p + FACE_DELTA[f];
            const neighbour = pad[front];
            if (OPAQUE[neighbour] === 1) continue;
            // Glass panes merge into one surface; leaves keep their inner faces
            // so canopies stay dense when seen through their own gaps.
            if (neighbour === id && id === Block.Glass) continue;
            this.emitFace(f, x, y, z, id, p, front);
          }
        }
      }
    }
    return { opaque: this.opaque.finish(), water: this.water.finish() };
  }

  /**
   * Copy the chunk and its eight neighbours into the padded buffer, with one
   * solid layer below the world (hides the underside of y = 0) and one empty
   * layer above it.
   */
  private fillPadded(world: World, chunk: Chunk): void {
    const pad = this.pad;
    pad.fill(0);
    pad.fill(Block.Stone, 0, PCOLS);
    let maxTop = 0;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const neighbour = world.getChunk(chunk.cx + dx, chunk.cz + dz);
        if (!neighbour) continue;
        const lx0 = dx < 0 ? CHUNK_SIZE - 1 : 0;
        const lx1 = dx > 0 ? 0 : CHUNK_SIZE - 1;
        const lz0 = dz < 0 ? CHUNK_SIZE - 1 : 0;
        const lz1 = dz > 0 ? 0 : CHUNK_SIZE - 1;
        const px0 = dx * CHUNK_SIZE + 1 + lx0;
        const pz0 = dz * CHUNK_SIZE + 1 + lz0;
        const src = neighbour.blocks;
        const top = Math.min(WORLD_HEIGHT - 1, neighbour.maxY);
        if (top > maxTop) maxTop = top;
        for (let y = 0; y <= top; y++) {
          const srcY = y << 8;
          const padY = (y + 1) * PCOLS;
          for (let lz = lz0; lz <= lz1; lz++) {
            const srcRow = srcY | (lz << 4);
            let dst = padY + (pz0 + lz - lz0) * PW + px0;
            for (let lx = lx0; lx <= lx1; lx++, dst++) pad[dst] = src[srcRow | lx];
          }
        }
      }
    }
    this.maxTop = maxTop;
    this.scanSkyHeights();
  }

  /** For every padded column: highest opaque block, and highest leaf block above it. */
  private scanSkyHeights(): void {
    const pad = this.pad;
    const solidTops = this.solidTops;
    const leafTops = this.leafTops;
    for (let col = 0; col < PCOLS; col++) {
      let y = this.maxTop + 1;
      let index = y * PCOLS + col;
      let leaf = -1;
      let solid = -1;
      while (y >= 0) {
        const id = pad[index];
        if (OPAQUE[id] === 1) {
          solid = y;
          break;
        }
        if (leaf < 0 && OCCLUDER[id] === 1) leaf = y;
        y--;
        index -= PCOLS;
      }
      solidTops[col] = solid;
      leafTops[col] = leaf;
    }
  }

  /** Skylight estimate in [0, 1] for the cell at a padded index. */
  private lightAt(index: number): number {
    const col = index % PCOLS;
    const y = ((index / PCOLS) | 0) - 1;
    const depth = this.solidTops[col] - y;
    let light = depth <= 0 ? 1 : depth >= LIGHT_FALLOFF ? 0 : 1 - depth / LIGHT_FALLOFF;
    if (this.leafTops[col] > y) light *= LEAF_SHADE;
    return light;
  }

  /**
   * @param block padded index of the block the face belongs to
   * @param front padded index of the cell in front of the face
   */
  private emitFace(f: number, x: number, y: number, z: number, id: number, block: number, front: number): void {
    const pad = this.pad;
    const layer = f === FACE_TOP ? TEX_TOP[id] : f === FACE_BOTTOM ? TEX_BOTTOM[id] : TEX_SIDE[id];
    const faceShade = FACE_SHADE[f];
    const out = this.opaque;
    out.reserve();
    let ao0 = 0;
    let ao1 = 0;
    let ao2 = 0;
    let ao3 = 0;
    for (let k = 0; k < 4; k++) {
      const slot = f * 4 + k;
      const d1 = SIDE1[slot];
      const d2 = SIDE2[slot];
      const dc = SIDE_C[slot];
      // The side and diagonal neighbours are measured from the block itself;
      // the cells used for light are the ones in the layer in front of the face.
      const o1 = OCCLUDER[pad[block + d1]];
      const o2 = OCCLUDER[pad[block + d2]];
      const oc = OCCLUDER[pad[block + dc]];
      const ao = o1 === 1 && o2 === 1 ? 0 : 3 - o1 - o2 - oc;

      // Average skylight over the open cells touching this corner.
      let light = this.lightAt(front);
      let samples = 1;
      if (o1 === 0) {
        light += this.lightAt(front + d1);
        samples++;
      }
      if (o2 === 0) {
        light += this.lightAt(front + d2);
        samples++;
      }
      if (oc === 0 && !(o1 === 1 && o2 === 1)) {
        light += this.lightAt(front + dc);
        samples++;
      }
      const shade = Math.round(255 * faceShade * AO_CURVE[ao] * (MIN_LIGHT + ((1 - MIN_LIGHT) * light) / samples));
      out.vertex(
        (x + CORNER_X[slot]) * S,
        (y + CORNER_Y[slot]) * S,
        (z + CORNER_Z[slot]) * S,
        layer,
        shade,
      );
      if (k === 0) ao0 = ao;
      else if (k === 1) ao1 = ao;
      else if (k === 2) ao2 = ao;
      else ao3 = ao;
    }
    // Split along the brighter diagonal so a single dark corner does not smear
    // into a streak across the quad.
    out.quadIndices(ao0 + ao2 > ao1 + ao3);
  }

  private emitWater(p: number, x: number, y: number, z: number): void {
    const pad = this.pad;
    const above = pad[p + PCOLS];
    const isSurface = KIND[above] !== KIND_WATER;
    const yTop = (y + 1) * S - (isSurface && OPAQUE[above] === 0 ? WATER_DROP : 0);
    const yBottom = y * S;
    const layer = TEX_TOP[Block.Water];
    const out = this.water;
    for (let f = 0; f < 6; f++) {
      const front = p + FACE_DELTA[f];
      const neighbour = pad[front];
      if (KIND[neighbour] === KIND_WATER || OPAQUE[neighbour] === 1) continue;
      const light = MIN_LIGHT + (1 - MIN_LIGHT) * this.lightAt(front);
      const shade = Math.round(255 * WATER_FACE_SHADE[f] * light);
      out.reserve();
      for (let k = 0; k < 4; k++) {
        const slot = f * 4 + k;
        out.vertex(
          (x + CORNER_X[slot]) * S,
          CORNER_Y[slot] === 1 ? yTop : yBottom,
          (z + CORNER_Z[slot]) * S,
          layer,
          shade,
        );
      }
      out.quadIndices(false);
    }
  }
}
