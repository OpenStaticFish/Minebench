/**
 * World data: the chunk map, block access, player edits and the budgeted
 * loading loop. Nothing in here touches WebGL, so it can be unit tested and
 * driven from a script.
 */
import { CHUNK_SIZE, WORLD_HEIGHT } from '../game/config';
import { Chunk } from './chunk';

const CHUNK_SHIFT = 4;

/** Packs chunk coordinates into one number usable as a Map key. */
export function chunkKey(cx: number, cz: number): number {
  return (cx + 0x8000) * 0x10000 + (cz + 0x8000);
}

/** Block index inside a chunk for world coordinates (y must be in range). */
export function blockIndex(x: number, y: number, z: number): number {
  return (y << 8) | ((z & 15) << 4) | (x & 15);
}

const circleCache = new Map<number, Int16Array>();

/**
 * Chunk offsets within `radius` chunks, nearest first: [dx, dz, dx, dz, ...].
 * `square` selects a square of half-width `radius` instead of a disc; the
 * square is what generation uses, because a disc of radius r + 1 does not
 * contain every diagonal neighbour of a chunk on the edge of the disc of
 * radius r, and a chunk cannot be meshed without all eight neighbours.
 */
function chunkOffsets(radius: number, square: boolean): Int16Array {
  const cacheKey = square ? -radius - 1 : radius;
  const cached = circleCache.get(cacheKey);
  if (cached) return cached;
  const list: [number, number, number][] = [];
  const limit = square ? Infinity : radius * radius + radius;
  for (let dz = -radius; dz <= radius; dz++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const d2 = dx * dx + dz * dz;
      if (d2 <= limit) list.push([dx, dz, d2]);
    }
  }
  list.sort((a, b) => a[2] - b[2]);
  const packed = new Int16Array(list.length * 2);
  for (let i = 0; i < list.length; i++) {
    packed[i * 2] = list[i][0];
    packed[i * 2 + 1] = list[i][1];
  }
  circleCache.set(cacheKey, packed);
  return packed;
}

/** What the world needs from a terrain generator: fill one chunk's block array. */
export interface ChunkGenerator {
  generateChunk(cx: number, cz: number, blocks: Uint8Array): void;
}

/** chunk key -> (block index -> block id) for every block the player changed. */
export type EditMap = Map<number, Map<number, number>>;

interface SavedEdits {
  v: 1;
  chunks: [key: number, pairs: number[]][];
}

/** Compact JSON for the edit map: `{ v, chunks: [[key, [index, id, ...]], ...] }`. */
export function serializeEdits(edits: EditMap): string {
  const chunks: SavedEdits['chunks'] = [];
  for (const [key, blocks] of edits) {
    const pairs: number[] = [];
    for (const [index, id] of blocks) pairs.push(index, id);
    chunks.push([key, pairs]);
  }
  return JSON.stringify({ v: 1, chunks } satisfies SavedEdits);
}

/** Parse saved edits. Anything malformed yields an empty map rather than throwing. */
export function parseEdits(json: string | null): EditMap {
  const edits: EditMap = new Map();
  if (!json) return edits;
  try {
    const parsed: unknown = JSON.parse(json);
    if (typeof parsed !== 'object' || parsed === null || !('chunks' in parsed)) return edits;
    const chunks = (parsed as { chunks: unknown }).chunks;
    if (!Array.isArray(chunks)) return edits;
    for (const entry of chunks) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'number' || !Array.isArray(entry[1])) continue;
      const blocks = new Map<number, number>();
      const pairs = entry[1] as unknown[];
      for (let i = 0; i + 1 < pairs.length; i += 2) {
        const index = pairs[i];
        const id = pairs[i + 1];
        if (typeof index === 'number' && typeof id === 'number') blocks.set(index, id);
      }
      edits.set(entry[0], blocks);
    }
  } catch {
    return new Map();
  }
  return edits;
}

export class World {
  readonly chunks = new Map<number, Chunk>();
  /** Called when a chunk leaves the loaded area so its geometry can be freed. */
  onUnload: ((chunk: Chunk) => void) | null = null;

  private readonly edits: EditMap;
  /** Chunks edited since the last step; remeshed immediately, ignoring the budget. */
  private readonly urgent = new Set<number>();
  private editsDirty = false;

  constructor(
    readonly generator: ChunkGenerator,
    edits: EditMap = new Map(),
  ) {
    this.edits = edits;
  }

  getChunk(cx: number, cz: number): Chunk | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  getBlock(x: number, y: number, z: number): number {
    if (y < 0 || y >= WORLD_HEIGHT) return 0;
    const chunk = this.chunks.get(chunkKey(x >> CHUNK_SHIFT, z >> CHUNK_SHIFT));
    return chunk ? chunk.blocks[blockIndex(x, y, z)] : 0;
  }

  /** True when the chunk containing this column is loaded (physics needs it). */
  isLoaded(x: number, z: number): boolean {
    return this.chunks.has(chunkKey(Math.floor(x) >> CHUNK_SHIFT, Math.floor(z) >> CHUNK_SHIFT));
  }

  /**
   * Change one block. Returns false when nothing changed or the chunk is not
   * loaded. The chunk and any neighbour sharing a touched corner are queued
   * for an immediate remesh.
   */
  setBlock(x: number, y: number, z: number, id: number): boolean {
    if (y < 0 || y >= WORLD_HEIGHT) return false;
    const cx = x >> CHUNK_SHIFT;
    const cz = z >> CHUNK_SHIFT;
    const key = chunkKey(cx, cz);
    const chunk = this.chunks.get(key);
    if (!chunk) return false;
    const index = blockIndex(x, y, z);
    if (chunk.blocks[index] === id) return false;

    chunk.blocks[index] = id;
    if (id !== 0 && y > chunk.maxY) chunk.maxY = y;

    let blocks = this.edits.get(key);
    if (!blocks) {
      blocks = new Map();
      this.edits.set(key, blocks);
    }
    blocks.set(index, id);
    this.editsDirty = true;

    this.markDirty(chunk);
    // Ambient occlusion and face culling read the 3x3 neighbourhood, so a block
    // on a chunk edge can dirty up to three neighbours.
    const lx = x & 15;
    const lz = z & 15;
    const dx = lx === 0 ? -1 : lx === 15 ? 1 : 0;
    const dz = lz === 0 ? -1 : lz === 15 ? 1 : 0;
    if (dx !== 0) this.markNeighbour(cx + dx, cz);
    if (dz !== 0) this.markNeighbour(cx, cz + dz);
    if (dx !== 0 && dz !== 0) this.markNeighbour(cx + dx, cz + dz);
    return true;
  }

  /** How many chunks `pendingAround` counts for a radius. */
  static circleSize(radius: number): number {
    return chunkOffsets(radius, false).length / 2;
  }

  /** Number of chunks within `radius` of a position that are not meshed yet. */
  pendingAround(x: number, z: number, radius: number): number {
    const ccx = Math.floor(x / CHUNK_SIZE);
    const ccz = Math.floor(z / CHUNK_SIZE);
    const offsets = chunkOffsets(radius, false);
    let pending = 0;
    for (let i = 0; i < offsets.length; i += 2) {
      const chunk = this.chunks.get(chunkKey(ccx + offsets[i], ccz + offsets[i + 1]));
      if (!chunk || !chunk.meshed) pending++;
    }
    return pending;
  }

  /**
   * Advance loading around a position for at most `budgetMs` milliseconds:
   * generate missing chunks (nearest first, out to one ring beyond the view
   * radius so every visible chunk has neighbours), hand dirty chunks within
   * the view radius to `onMesh`, and drop chunks that are far outside it.
   */
  step(
    centerX: number,
    centerZ: number,
    radius: number,
    budgetMs: number,
    onMesh: (chunk: Chunk) => void,
  ): void {
    const ccx = Math.floor(centerX / CHUNK_SIZE);
    const ccz = Math.floor(centerZ / CHUNK_SIZE);
    const deadline = performance.now() + budgetMs;

    if (this.urgent.size > 0) {
      for (const key of this.urgent) {
        const chunk = this.chunks.get(key);
        if (chunk && chunk.dirty && this.hasNeighbours(chunk)) {
          chunk.dirty = false;
          onMesh(chunk);
        }
      }
      this.urgent.clear();
    }

    const generate = chunkOffsets(radius + 1, true);
    let hasTime = true;
    for (let i = 0; i < generate.length; i += 2) {
      const cx = ccx + generate[i];
      const cz = ccz + generate[i + 1];
      const key = chunkKey(cx, cz);
      if (this.chunks.has(key)) continue;
      this.createChunk(cx, cz, key);
      if (performance.now() > deadline) {
        hasTime = false;
        break;
      }
    }

    if (hasTime) {
      const meshOrder = chunkOffsets(radius, false);
      for (let i = 0; i < meshOrder.length; i += 2) {
        const chunk = this.chunks.get(chunkKey(ccx + meshOrder[i], ccz + meshOrder[i + 1]));
        if (!chunk || !chunk.dirty || !this.hasNeighbours(chunk)) continue;
        chunk.dirty = false;
        onMesh(chunk);
        if (performance.now() > deadline) break;
      }
    }

    const unloadBeyond = radius + 2;
    for (const [key, chunk] of this.chunks) {
      if (Math.abs(chunk.cx - ccx) > unloadBeyond || Math.abs(chunk.cz - ccz) > unloadBeyond) {
        this.chunks.delete(key);
        this.onUnload?.(chunk);
      }
    }
  }

  /** True when the edits changed since the last call; used to schedule saves. */
  takeEditsDirty(): boolean {
    const dirty = this.editsDirty;
    this.editsDirty = false;
    return dirty;
  }

  /** The edit map, for persistence. */
  exportEdits(): EditMap {
    return this.edits;
  }

  private createChunk(cx: number, cz: number, key: number): void {
    const chunk = new Chunk(cx, cz, key);
    this.generator.generateChunk(cx, cz, chunk.blocks);
    const edits = this.edits.get(key);
    let maxY = 0;
    const blocks = chunk.blocks;
    // Scan whole layers from the top; the mesher and the skylight pass stop
    // at maxY, so it has to cover every column, not just one.
    for (let y = WORLD_HEIGHT - 1; y > 0 && maxY === 0; y--) {
      const end = (y + 1) << 8;
      for (let i = y << 8; i < end; i++) {
        if (blocks[i] !== 0) {
          maxY = y;
          break;
        }
      }
    }
    if (edits) {
      for (const [index, id] of edits) {
        blocks[index] = id;
        const y = index >> 8;
        if (id !== 0 && y > maxY) maxY = y;
      }
    }
    chunk.maxY = maxY;
    this.chunks.set(key, chunk);
  }

  private markDirty(chunk: Chunk): void {
    chunk.dirty = true;
    chunk.meshed = false;
    this.urgent.add(chunk.key);
  }

  private markNeighbour(cx: number, cz: number): void {
    const neighbour = this.chunks.get(chunkKey(cx, cz));
    if (neighbour) this.markDirty(neighbour);
  }

  /** A chunk can only be meshed once all eight neighbours exist. */
  private hasNeighbours(chunk: Chunk): boolean {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        if ((dx !== 0 || dz !== 0) && !this.chunks.has(chunkKey(chunk.cx + dx, chunk.cz + dz))) {
          return false;
        }
      }
    }
    return true;
  }
}
