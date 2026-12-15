import { CHUNK_SIZE, WORLD_HEIGHT } from './constants';
import { Block, isSolidBlock, type BlockId } from './blocks';
import { chunkIndex, generateChunkBlocks } from './terrain';

const CHUNK_KEY_OFFSET = 2_000_000;
const CHUNK_KEY_SPAN = 4_000_001;

function chunkKey(cx: number, cz: number): number {
  return (cx + CHUNK_KEY_OFFSET) * CHUNK_KEY_SPAN + (cz + CHUNK_KEY_OFFSET);
}

export interface ChunkEdit {
  readonly index: number;
  readonly block: BlockId;
}

export function chunkCoordsFromKey(key: number): { cx: number; cz: number } {
  const cx = Math.floor(key / CHUNK_KEY_SPAN) - CHUNK_KEY_OFFSET;
  const cz = (key % CHUNK_KEY_SPAN) - CHUNK_KEY_OFFSET;
  return { cx, cz };
}

/**
 * Chunked voxel storage. Chunks are generated deterministically on demand and
 * player edits are kept separately so they survive chunk unloading/reloading.
 */
export class World {
  readonly seed: number;
  private readonly chunks = new Map<number, Uint8Array>();
  private readonly edits = new Map<number, Map<number, BlockId>>();

  constructor(seed: number) {
    this.seed = seed;
  }

  hasChunk(cx: number, cz: number): boolean {
    return this.chunks.has(chunkKey(cx, cz));
  }

  /** Returns chunk data, generating it (and re-applying edits) if necessary. */
  getChunk(cx: number, cz: number): Uint8Array {
    const key = chunkKey(cx, cz);
    const existing = this.chunks.get(key);
    if (existing) return existing;

    const blocks = generateChunkBlocks(this.seed, cx, cz);
    const chunkEdits = this.edits.get(key);
    if (chunkEdits) {
      for (const [index, block] of chunkEdits) {
        if (index >= 0 && index < blocks.length) blocks[index] = block;
      }
    }
    this.chunks.set(key, blocks);
    return blocks;
  }

  /** Loads a chunk without generating it. Used by streaming/mesh helpers. */
  peekChunk(cx: number, cz: number): Uint8Array | undefined {
    return this.chunks.get(chunkKey(cx, cz));
  }

  unloadChunk(cx: number, cz: number): boolean {
    return this.chunks.delete(chunkKey(cx, cz));
  }

  /** Drops cached chunk arrays outside the radius (edits are preserved). */
  pruneChunks(centerCx: number, centerCz: number, maxRadius: number): number {
    let removed = 0;
    for (const key of Array.from(this.chunks.keys())) {
      const { cx, cz } = chunkCoordsFromKey(key);
      if (Math.hypot(cx - centerCx, cz - centerCz) > maxRadius) {
        this.chunks.delete(key);
        removed++;
      }
    }
    return removed;
  }

  get loadedChunkCount(): number {
    return this.chunks.size;
  }

  get editCount(): number {
    let count = 0;
    for (const map of this.edits.values()) count += map.size;
    return count;
  }

  getBlock(wx: number, wy: number, wz: number): number {
    if (wy < 0) return Block.Bedrock;
    if (wy >= WORLD_HEIGHT) return Block.Air;
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_SIZE;
    const lz = z - cz * CHUNK_SIZE;
    return chunk[chunkIndex(lx, y, lz)] ?? Block.Air;
  }

  isSolidAt(wx: number, wy: number, wz: number): boolean {
    return isSolidBlock(this.getBlock(wx, wy, wz));
  }

  /** Edits a single block and records the change in world data. */
  setBlock(wx: number, wy: number, wz: number, id: BlockId): boolean {
    if (wy < 1 || wy >= WORLD_HEIGHT) return false;
    const x = Math.floor(wx);
    const y = Math.floor(wy);
    const z = Math.floor(wz);
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    const chunk = this.getChunk(cx, cz);
    const lx = x - cx * CHUNK_SIZE;
    const lz = z - cz * CHUNK_SIZE;
    const index = chunkIndex(lx, y, lz);
    if (chunk[index] === id) return false;

    chunk[index] = id;
    const key = chunkKey(cx, cz);
    let chunkEdits = this.edits.get(key);
    if (!chunkEdits) {
      chunkEdits = new Map<number, BlockId>();
      this.edits.set(key, chunkEdits);
    }
    chunkEdits.set(index, id);
    return true;
  }

  /** Finds the highest solid (non-plant, non-liquid) block in a column. */
  highestSolid(x: number, z: number): number {
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
      const block = this.getBlock(x, y, z);
      if (block !== Block.Air && isSolidBlock(block)) return y;
    }
    return 0;
  }
}
