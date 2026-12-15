import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT } from './constants';
import { Block, type BlockId } from './blocks';
import { fbm2D, hash2, hash3, noise2D, noise3D, ridged2D, smoothstep } from './noise';

export type BiomeId = 'meadow' | 'woodland' | 'highlands' | 'dunes' | 'shore' | 'tidewater';

export const BIOME_LABELS: Record<BiomeId, string> = {
  meadow: 'Lumen Meadow',
  woodland: 'Glowleaf Woodland',
  highlands: 'Frostpeak Highlands',
  dunes: 'Amber Dunes',
  shore: 'Pearl Shore',
  tidewater: 'Tidewater',
};

export interface ColumnInfo {
  /** Topmost solid terrain block's y coordinate (before water). */
  readonly surface: number;
  readonly biome: BiomeId;
  readonly temperature: number;
  readonly moisture: number;
  readonly mountain: number;
}

export type TreeKind = 'broadleaf' | 'pine';

export interface TreeSpec {
  readonly x: number;
  readonly z: number;
  readonly surface: number;
  readonly topY: number;
  readonly kind: TreeKind;
}

const TREE_CELL = 6;
const SNOWLINE = 70;
/** Above this height the highlands are bare alpine rock: no trees grow. */
const HIGHLAND_TREELINE = 58;

export function snowLineAt(seed: number, x: number, z: number): number {
  return SNOWLINE + noise2D(x * 0.05, z * 0.05, seed + 67) * 3;
}

/**
 * Continuous-ish terrain field. Deterministic from (seed, x, z).
 * Broad continents + rolling hills + ridged mountain mask + dry/temperate
 * climate bands give visibly distinct regions without any chunk coupling.
 */
export function columnInfo(seed: number, x: number, z: number): ColumnInfo {
  const cont = fbm2D(x * 0.0044, z * 0.0044, seed + 1, 4);
  const hills = fbm2D(x * 0.017 + 37.1, z * 0.017 - 19.7, seed + 17, 4);
  const ridge = ridged2D(x * 0.0105 - 11.3, z * 0.0105 + 7.9, seed + 31, 4);
  const fine = noise2D(x * 0.08, z * 0.08, seed + 53);

  const mountain = smoothstep(0.02, 0.34, cont + hills * 0.24);
  let raw = SEA_LEVEL + 2.2 + cont * 19 + hills * 7.5;
  raw += Math.pow(ridge, 1.5) * mountain * 42;
  raw += fine * 0.9;

  // Gentle inland basins so lakes and bays appear away from the main coast.
  const basin = smoothstep(0.06, 0.34, fbm2D(x * 0.008 - 70, z * 0.008 + 30, seed + 71, 2) * -1);
  raw -= basin * 9;

  const surface = Math.max(3, Math.min(WORLD_HEIGHT - 12, Math.round(raw)));
  const temperature = fbm2D(x * 0.0023 + 12.7, z * 0.0023 - 8.3, seed + 83, 3);
  const moisture = fbm2D(x * 0.0027 - 61.1, z * 0.0027 + 44.9, seed + 97, 3);

  let biome: BiomeId;
  if (surface < SEA_LEVEL - 1) {
    biome = 'tidewater';
  } else if (surface <= SEA_LEVEL + 1) {
    biome = 'shore';
  } else if (temperature > 0.07 && moisture < -0.04) {
    biome = 'dunes';
  } else if (surface >= 52 || (mountain > 0.55 && surface >= 47)) {
    biome = 'highlands';
  } else if (moisture > 0.025) {
    biome = 'woodland';
  } else {
    biome = 'meadow';
  }

  return { surface, biome, temperature, moisture, mountain };
}

export function biomeAt(seed: number, x: number, z: number): BiomeId {
  return columnInfo(seed, Math.floor(x), Math.floor(z)).biome;
}

/** Top visible block material for a given column (before water/trees). */
function topBlockFor(info: ColumnInfo, seed: number, x: number, z: number): BlockId {
  const h = info.surface;
  switch (info.biome) {
    case 'tidewater':
      return h < SEA_LEVEL - 6 ? Block.Sand : Block.Sand;
    case 'shore':
    case 'dunes':
      return Block.Sand;
    case 'highlands': {
      if (h >= snowLineAt(seed, x, z)) return Block.Snow;
      if (h >= 52) return Block.Stone;
      return Block.Grass;
    }
    case 'woodland':
    case 'meadow':
    default:
      return Block.Grass;
  }
}

function subBlockFor(top: BlockId): BlockId {
  if (top === Block.Grass) return Block.Dirt;
  if (top === Block.Sand) return Block.Sand;
  if (top === Block.Snow) return Block.Stone;
  return Block.Stone;
}

/**
 * Caves: two intersecting 3D noise fields carve winding tunnels, plus shallow
 * pockets near hilltops create visible carved openings above sea level.
 */
export function isCarvedAt(seed: number, x: number, y: number, z: number, surface: number): boolean {
  if (y <= 2 || y > surface) return false;
  const c1 = noise3D(x * 0.046, y * 0.078, z * 0.046, seed + 41);
  const c2 = noise3D(x * 0.046 + 31.7, y * 0.078 - 17.3, z * 0.046 - 12.9, seed + 43);
  const tunnel = Math.abs(c1) < 0.062 && Math.abs(c2) < 0.072;
  if (tunnel && y <= surface - 2) return true;

  if (surface > SEA_LEVEL + 5 && y >= surface - 4) {
    const pocket = noise3D(x * 0.058 + 5.2, y * 0.086 - 2.1, z * 0.058 + 9.4, seed + 47);
    if (pocket < -0.34) return true;
  }
  return false;
}

/** True when the column's top two terrain layers survived cave carving. */
export function surfaceIntact(seed: number, x: number, z: number, info: ColumnInfo): boolean {
  if (isCarvedAt(seed, x, info.surface, z, info.surface)) return false;
  if (isCarvedAt(seed, x, info.surface - 1, z, info.surface)) return false;
  return true;
}

export function treeInCell(seed: number, gx: number, gz: number): TreeSpec | null {
  const roll = hash2(gx, gz, seed + 301);
  const tx = gx * TREE_CELL + 1 + Math.floor(hash2(gx, gz, seed + 302) * 4);
  const tz = gz * TREE_CELL + 1 + Math.floor(hash2(gx, gz, seed + 303) * 4);
  const info = columnInfo(seed, tx, tz);
  if (info.surface <= SEA_LEVEL + 2) return null;
  if (info.biome === 'shore' || info.biome === 'dunes' || info.biome === 'tidewater') return null;
  if (info.biome === 'highlands' && info.surface > HIGHLAND_TREELINE) return null;

  const density =
    info.biome === 'woodland'
      ? 0.64
      : info.biome === 'meadow'
        ? 0.15
        : info.biome === 'highlands'
          ? 0.30
          : 0;
  if (roll > density) return null;
  if (!surfaceIntact(seed, tx, tz, info)) return null;

  const kind: TreeKind =
    info.biome === 'highlands' ||
    (info.biome === 'woodland' && hash2(gx, gz, seed + 304) < 0.18)
      ? 'pine'
      : 'broadleaf';

  const trunkHeight =
    kind === 'pine'
      ? 6 + Math.floor(hash2(gx, gz, seed + 305) * 3)
      : 4 + Math.floor(hash2(gx, gz, seed + 306) * 3);

  return {
    x: tx,
    z: tz,
    surface: info.surface,
    topY: info.surface + trunkHeight,
    kind,
  };
}

type LocalWriter = (wx: number, wy: number, wz: number, id: BlockId, onlyAir: boolean) => void;

function stampTree(tree: TreeSpec, write: LocalWriter): void {
  // Trunk
  for (let y = tree.surface + 1; y <= tree.topY; y++) {
    write(tree.x, y, tree.z, Block.Wood, false);
  }

  if (tree.kind === 'pine') {
    const leaf = Block.PineLeaves;
    // Conical tiers: two wide layers, three medium layers, a tip, and a spike.
    for (let dy = -5; dy <= 1; dy++) {
      const y = tree.topY + dy;
      const radius = dy <= -4 ? 2 : dy <= -1 ? 1 : 0;
      for (let dx = -radius; dx <= radius; dx++) {
        for (let dz = -radius; dz <= radius; dz++) {
          if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
          if (dy === 0 && dx === 0 && dz === 0) continue;
          write(tree.x + dx, y, tree.z + dz, leaf, true);
        }
      }
    }
    return;
  }

  // Broadleaf canopy: two wide lower layers and a softer crown.
  for (let dy = -2; dy <= 1; dy++) {
    const y = tree.topY + dy;
    const radius = dy <= -1 ? 2 : 1;
    for (let dx = -radius; dx <= radius; dx++) {
      for (let dz = -radius; dz <= radius; dz++) {
        if (radius === 2 && Math.abs(dx) === 2 && Math.abs(dz) === 2) continue;
        if (dy === 1 && Math.abs(dx) + Math.abs(dz) > 1) continue;
        if (dy === 0 && dx === 0 && dz === 0) continue;
        write(tree.x + dx, y, tree.z + dz, Block.Leaves, true);
      }
    }
  }
}

export function chunkIndex(lx: number, y: number, lz: number): number {
  return lx + lz * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;
}

/**
 * Generate one 16 x WORLD_HEIGHT x 16 chunk of blocks.
 * Chunk-independent: features that cross borders are recomputed in a margin,
 * so loading chunks in any order yields identical terrain.
 */
export function generateChunkBlocks(seed: number, cx: number, cz: number): Uint8Array {
  const blocks = new Uint8Array(CHUNK_SIZE * CHUNK_SIZE * WORLD_HEIGHT);
  const baseX = cx * CHUNK_SIZE;
  const baseZ = cz * CHUNK_SIZE;

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const info = columnInfo(seed, wx, wz);
      const h = info.surface;
      const top = topBlockFor(info, seed, wx, wz);
      const sub = subBlockFor(top);
      const subDepth = top === Block.Grass ? 3 : top === Block.Sand ? 4 : 2;

      blocks[chunkIndex(lx, 0, lz)] = Block.Bedrock;

      for (let y = 1; y <= h; y++) {
        if (y <= 2 && hash3(wx, y, wz, seed + 5) < 0.45) {
          blocks[chunkIndex(lx, y, lz)] = Block.Bedrock;
          continue;
        }
        if (isCarvedAt(seed, wx, y, wz, h)) continue;

        let id: BlockId;
        if (y === h) {
          id = top;
        } else if (y >= h - subDepth) {
          id = sub;
        } else {
          id = Block.Stone;
          // Rare sunstone flecks in deep rock.
          if (y < 36 && hash3(wx, y, wz, seed + 113) < 0.0038) {
            id = Block.Sunstone;
          }
        }
        blocks[chunkIndex(lx, y, lz)] = id;
      }

      // Fill water up to sea level.
      for (let y = h + 1; y <= SEA_LEVEL; y++) {
        if (y <= 0) continue;
        const idx = chunkIndex(lx, y, lz);
        if (blocks[idx] === Block.Air) blocks[idx] = Block.Water;
      }
    }
  }

  // Trees: scan a margin of tree cells so canopies/trunks crossing the border
  // are written into this chunk deterministically.
  const write: LocalWriter = (wx, wy, wz, id, onlyAir) => {
    const lx = wx - baseX;
    const lz = wz - baseZ;
    if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE) return;
    if (wy < 0 || wy >= WORLD_HEIGHT) return;
    const idx = chunkIndex(lx, wy, lz);
    const existing = blocks[idx] ?? Block.Air;
    if (onlyAir) {
      if (existing !== Block.Air) return;
    } else if (existing === Block.Bedrock) {
      return;
    }
    blocks[idx] = id;
  };

  const minGx = Math.floor((baseX - 4) / TREE_CELL);
  const maxGx = Math.floor((baseX + CHUNK_SIZE + 3) / TREE_CELL);
  const minGz = Math.floor((baseZ - 4) / TREE_CELL);
  const maxGz = Math.floor((baseZ + CHUNK_SIZE + 3) / TREE_CELL);
  for (let gz = minGz; gz <= maxGz; gz++) {
    for (let gx = minGx; gx <= maxGx; gx++) {
      const tree = treeInCell(seed, gx, gz);
      if (tree) stampTree(tree, write);
    }
  }

  // Ground cover: ferns and emberblooms on open grass.
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = baseX + lx;
      const wz = baseZ + lz;
      const info = columnInfo(seed, wx, wz);
      if (info.biome !== 'meadow' && info.biome !== 'woodland') continue;
      if (info.surface + 1 >= WORLD_HEIGHT) continue;
      const groundIdx = chunkIndex(lx, info.surface, lz);
      const aboveIdx = chunkIndex(lx, info.surface + 1, lz);
      if (blocks[groundIdx] !== Block.Grass || blocks[aboveIdx] !== Block.Air) continue;
      const r = hash2(wx, wz, seed + 401);
      const density = info.biome === 'woodland' ? 0.20 : 0.12;
      if (r < density * 0.16) {
        blocks[aboveIdx] = Block.EmberFlower;
      } else if (r < density) {
        blocks[aboveIdx] = Block.TallGrass;
      }
    }
  }

  return blocks;
}

export function surfaceYAt(seed: number, x: number, z: number): number {
  return columnInfo(seed, Math.floor(x), Math.floor(z)).surface;
}
