import { CHUNK_VOLUME } from '../game/config';

/** Anything that owns GPU resources and must be released explicitly. */
export interface Disposable {
  dispose(): void;
}

/**
 * One CHUNK_SIZE x WORLD_HEIGHT x CHUNK_SIZE column of block ids.
 * Index layout is `x | z << 4 | y << 8`, so a horizontal slice is contiguous.
 */
export class Chunk {
  /** Geometry no longer matches `blocks`. */
  dirty = true;
  /** Has been meshed since it last became dirty. */
  meshed = false;
  /** Highest y that contains a non-air block. */
  maxY = 0;
  /** Renderer-owned geometry handle; disposed when the chunk unloads. */
  mesh: Disposable | null = null;

  readonly blocks = new Uint8Array(CHUNK_VOLUME);

  constructor(
    readonly cx: number,
    readonly cz: number,
    readonly key: number,
  ) {}
}
