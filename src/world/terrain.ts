/**
 * Seeded terrain generator.
 *
 * The generator is a pure function of (seed, x, y, z): `generateChunk` can be
 * called for any chunk in any order and always produces the same blocks. That
 * is what lets trees cross chunk borders (a chunk simply evaluates the tree
 * origins in a small margin around itself) and what makes edits easy to store
 * as a diff against the generated world.
 *
 * Height is built from four 2D noise fields:
 *   continent  - low frequency land/ocean split
 *   hills      - rolling relief, scaled by a second "hilliness" field
 *   mountains  - a mask that enables ridged noise for high ranges
 * Biome comes from temperature/moisture fields plus height.
 * Caves are carved with 3D noise: two fields whose zero-crossings intersect in
 * winding tunnels, plus a low-frequency field for larger caverns.
 */
import { CHUNK_SIZE, SEA_LEVEL, WORLD_HEIGHT } from '../game/config';
import { Block } from './blocks';
import { SimplexNoise, fbm2, hash2D, hashString } from './noise';

export const Biome = {
  Ocean: 0,
  Beach: 1,
  Meadow: 2,
  Forest: 3,
  MapleGrove: 4,
  Taiga: 5,
  Desert: 6,
  Highlands: 7,
  Snowcap: 8,
} as const;

export type Biome = (typeof Biome)[keyof typeof Biome];

export const BIOME_NAMES: readonly string[] = [
  'Open water',
  'Shore',
  'Meadow',
  'Forest',
  'Maple grove',
  'Pine taiga',
  'Desert',
  'Highlands',
  'Snowcap',
];

export interface Column {
  /** y of the top solid terrain block, before caves and trees. */
  height: number;
  biome: Biome;
}

const TREE_OAK = 0;
const TREE_BIG_OAK = 1;
const TREE_MAPLE = 2;
const TREE_PINE = 3;
const TREE_CACTUS = 4;

/** One candidate tree per TREE_GRID x TREE_GRID cell keeps trunks apart. */
const TREE_GRID = 6;
/** Canopy radius (3) plus one block of slack. */
const TREE_MARGIN = 5;
/** Solid blocks that must remain above a cavern. */
const CAVERN_ROOF = 9;

export interface TreeSpec {
  readonly x: number;
  readonly z: number;
  /** y of the first trunk block. */
  readonly base: number;
  readonly trunk: number;
  readonly kind: number;
  readonly seed: number;
}

const clamp = (v: number, lo: number, hi: number): number => (v < lo ? lo : v > hi ? hi : v);

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Land height (relative to sea level) as a function of continentalness. */
const BASE_SPLINE: readonly (readonly [number, number])[] = [
  [-1.0, -20],
  [-0.5, -15],
  [-0.14, -4],
  [-0.03, 1.5],
  [0.28, 7],
  [1.0, 12],
];

function baseHeight(continent: number): number {
  for (let i = 1; i < BASE_SPLINE.length; i++) {
    const [c1, h1] = BASE_SPLINE[i];
    const [c0, h0] = BASE_SPLINE[i - 1];
    if (continent <= c1) return h0 + (h1 - h0) * clamp((continent - c0) / (c1 - c0), 0, 1);
  }
  return BASE_SPLINE[BASE_SPLINE.length - 1][1];
}

export class TerrainGenerator {
  readonly seed: string;

  private readonly nContinent: SimplexNoise;
  private readonly nHills: SimplexNoise;
  private readonly nHillAmp: SimplexNoise;
  private readonly nMount: SimplexNoise;
  private readonly nRidge: SimplexNoise;
  private readonly nTemp: SimplexNoise;
  private readonly nMoist: SimplexNoise;
  private readonly nDetail: SimplexNoise;
  private readonly nCaveA: SimplexNoise;
  private readonly nCaveB: SimplexNoise;
  private readonly nCaveC: SimplexNoise;

  private readonly seedA: number;
  private readonly seedB: number;
  private readonly seedC: number;
  private readonly seedD: number;
  private readonly seedE: number;
  private readonly seedF: number;

  private readonly scratch: Column = { height: 0, biome: Biome.Ocean };
  /** Temperature of the column evaluated most recently by `column`/`biomeAt`. */
  private lastTemperature = 0;

  constructor(seed: string) {
    this.seed = seed;
    const h = hashString(seed);
    const noise = (k: number): SimplexNoise => new SimplexNoise((h + Math.imul(k, 0x9e3779b1)) >>> 0);
    this.nContinent = noise(1);
    this.nHills = noise(2);
    this.nHillAmp = noise(3);
    this.nMount = noise(4);
    this.nRidge = noise(5);
    this.nTemp = noise(6);
    this.nMoist = noise(7);
    this.nDetail = noise(8);
    this.nCaveA = noise(9);
    this.nCaveB = noise(10);
    this.nCaveC = noise(11);
    this.seedA = (h ^ 0x51ed270b) >>> 0;
    this.seedB = (h ^ 0x2545f491) >>> 0;
    this.seedC = (h ^ 0x9e3779b9) >>> 0;
    this.seedD = (h ^ 0x85ebca6b) >>> 0;
    this.seedE = (h ^ 0xc2b2ae35) >>> 0;
    this.seedF = (h ^ 0x27d4eb2f) >>> 0;
  }

  /** y of the top solid terrain block of a column (caves and trees not included). */
  heightAt(x: number, z: number): number {
    // A small bias towards land keeps oceans from dominating the map.
    const continent = fbm2(this.nContinent, x / 300, z / 300, 3) + 0.06;
    const land = smoothstep(-0.1, 0.1, continent);
    const hilliness = fbm2(this.nHillAmp, x / 210 + 17.3, z / 210 - 9.1, 2) * 0.5 + 0.5;
    const hills = fbm2(this.nHills, x / 72, z / 72, 4);
    let height = baseHeight(continent) + hills * (2 + 9 * hilliness) * (0.3 + 0.7 * land);

    const mountain =
      smoothstep(0.1, 0.48, fbm2(this.nMount, x / 260 - 51.7, z / 260 + 23.9, 2)) *
      smoothstep(0.0, 0.22, continent);
    if (mountain > 0.001) {
      const ridge = 1 - Math.abs(fbm2(this.nRidge, x / 100, z / 100, 4));
      height += mountain * (ridge * ridge * ridge * 42 + 6);
    }
    return clamp(Math.round(SEA_LEVEL + height), 3, WORLD_HEIGHT - 4);
  }

  biomeAt(x: number, z: number, height: number): Biome {
    const temperature = fbm2(this.nTemp, x / 420, z / 420, 2);
    const moisture = fbm2(this.nMoist, x / 300, z / 300, 2);
    this.lastTemperature = temperature;
    if (height < SEA_LEVEL - 1) return Biome.Ocean;
    if (height <= SEA_LEVEL + 1) return Biome.Beach;
    // Small-scale jitter keeps biome borders from following smooth contours.
    const jitter = this.nDetail.noise2D(x / 14, z / 14);
    if (height > SEA_LEVEL + 24 + jitter * 3) {
      return height > SEA_LEVEL + 40 + jitter * 3 || temperature < -0.35 ? Biome.Snowcap : Biome.Highlands;
    }
    if (temperature > 0.22 + jitter * 0.05 && moisture < 0.05) return Biome.Desert;
    if (temperature < -0.25) return Biome.Taiga;
    if (moisture > 0.1) return temperature < -0.02 ? Biome.MapleGrove : Biome.Forest;
    return Biome.Meadow;
  }

  /** Height and biome of a column in one call (avoids recomputing climate). */
  column(x: number, z: number, out: Column): Column {
    out.height = this.heightAt(x, z);
    out.biome = this.biomeAt(x, z, out.height);
    return out;
  }

  /**
   * True when the cave noise removes the block at this position. Tunnels may
   * break through the surface (those are the visible cave mouths); the large
   * caverns are only carved where the caller allows them, well below ground.
   */
  isCarved(x: number, y: number, z: number, includeCaverns = true): boolean {
    const s = 1 / 38;
    const sy = y * s * 1.35;
    const a = this.nCaveA.noise3D(x * s, sy, z * s);
    const b = this.nCaveB.noise3D(x * s, sy, z * s);
    const depth = clamp((SEA_LEVEL + 8 - y) / 40, 0, 1);
    if (a * a + b * b < 0.0075 + 0.006 * depth) return true;
    if (!includeCaverns) return false;
    return this.nCaveC.noise3D(x / 60, y / 34, z / 60) > 0.72 - 0.06 * depth;
  }

  /** The tree rooted in a grid cell, or null if that cell has none. */
  treeInCell(cellX: number, cellZ: number): TreeSpec | null {
    const x = this.treeOriginX(cellX, cellZ);
    const z = this.treeOriginZ(cellX, cellZ);
    const col = this.column(x, z, this.scratch);
    const h = col.height;
    if (h <= SEA_LEVEL + 1) return null;

    const roll = hash2D(cellX, cellZ, this.seedC);
    const variant = hash2D(cellX, cellZ, this.seedD);
    let kind: number;
    let density: number;
    switch (col.biome) {
      case Biome.Meadow:
        kind = TREE_OAK;
        density = 0.12;
        break;
      case Biome.Forest:
        kind = variant < 0.1 ? TREE_BIG_OAK : TREE_OAK;
        density = 0.9;
        break;
      case Biome.MapleGrove:
        kind = variant < 0.85 ? TREE_MAPLE : TREE_OAK;
        density = 0.75;
        break;
      case Biome.Taiga:
        kind = TREE_PINE;
        density = 0.65;
        break;
      case Biome.Desert:
        kind = TREE_CACTUS;
        density = 0.2;
        break;
      default:
        return null;
    }
    if (roll >= density) return null;

    // Reject steep ground so trunks do not hang over cliff edges.
    const slope = Math.max(
      Math.abs(this.heightAt(x + 2, z) - h),
      Math.abs(this.heightAt(x - 2, z) - h),
      Math.abs(this.heightAt(x, z + 2) - h),
      Math.abs(this.heightAt(x, z - 2) - h),
    );
    if (slope > 2 || this.isCarved(x, h, z, false)) return null;

    const size = hash2D(cellX, cellZ, this.seedE);
    let trunk: number;
    switch (kind) {
      case TREE_OAK:
        trunk = 4 + Math.floor(size * 3);
        break;
      case TREE_BIG_OAK:
        trunk = 7 + Math.floor(size * 3);
        break;
      case TREE_MAPLE:
        trunk = 5 + Math.floor(size * 2);
        break;
      case TREE_PINE:
        trunk = 7 + Math.floor(size * 4);
        break;
      default:
        trunk = 1 + Math.floor(size * 3);
    }
    return { x, z, base: h + 1, trunk, kind, seed: (this.seedF ^ Math.imul(cellX, 73856093) ^ Math.imul(cellZ, 19349663)) | 0 };
  }

  /** The tree whose trunk stands in this column, if any. */
  treeAt(x: number, z: number): TreeSpec | null {
    const tree = this.treeInCell(Math.floor(x / TREE_GRID), Math.floor(z / TREE_GRID));
    return tree && tree.x === x && tree.z === z ? tree : null;
  }

  /** True when a tree trunk stands within `radius` blocks of a column. */
  hasTreeNear(x: number, z: number, radius: number): boolean {
    const cellX0 = Math.floor((x - radius) / TREE_GRID);
    const cellX1 = Math.floor((x + radius) / TREE_GRID);
    const cellZ0 = Math.floor((z - radius) / TREE_GRID);
    const cellZ1 = Math.floor((z + radius) / TREE_GRID);
    for (let cellZ = cellZ0; cellZ <= cellZ1; cellZ++) {
      for (let cellX = cellX0; cellX <= cellX1; cellX++) {
        // Cheap rejection first: most cells hold their tree somewhere else.
        if (Math.abs(this.treeOriginX(cellX, cellZ) - x) > radius) continue;
        if (Math.abs(this.treeOriginZ(cellX, cellZ) - z) > radius) continue;
        if (this.treeInCell(cellX, cellZ)) return true;
      }
    }
    return false;
  }

  private treeOriginX(cellX: number, cellZ: number): number {
    return cellX * TREE_GRID + 1 + Math.floor(hash2D(cellX, cellZ, this.seedA) * (TREE_GRID - 2));
  }

  private treeOriginZ(cellX: number, cellZ: number): number {
    return cellZ * TREE_GRID + 1 + Math.floor(hash2D(cellX, cellZ, this.seedB) * (TREE_GRID - 2));
  }

  /** Fill `blocks` with the generated content of chunk (cx, cz). */
  generateChunk(cx: number, cz: number, blocks: Uint8Array): void {
    const baseX = cx * CHUNK_SIZE;
    const baseZ = cz * CHUNK_SIZE;
    const col = this.scratch;

    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = baseX + lx;
        const wz = baseZ + lz;
        this.column(wx, wz, col);
        const h = col.height;
        const patch = this.nDetail.noise2D(wx / 6 + 40, wz / 6 - 40);
        const index = lx + (lz << 4);

        let top: number = Block.Stone;
        let fill: number = Block.Stone;
        let fillDepth = 0;
        switch (col.biome) {
          case Biome.Meadow:
          case Biome.Forest:
          case Biome.MapleGrove:
            top = Block.Grass;
            fill = Block.Dirt;
            fillDepth = 3;
            break;
          case Biome.Taiga:
            top = Block.SnowGrass;
            fill = Block.Dirt;
            fillDepth = 3;
            break;
          case Biome.Beach:
            top = Block.Sand;
            fill = Block.Sand;
            fillDepth = 3;
            break;
          case Biome.Desert:
            top = Block.Sand;
            fill = Block.Sand;
            fillDepth = 4;
            break;
          case Biome.Ocean:
            // Shallow shelves are sandy; deeper water alternates sand and gravel.
            top = SEA_LEVEL - 1 - h <= 4 || patch < 0.1 ? Block.Sand : Block.Gravel;
            fill = top;
            fillDepth = 3;
            break;
          case Biome.Highlands:
            top = patch > 0.45 ? Block.Grass : patch < -0.55 ? Block.Gravel : Block.Stone;
            break;
          case Biome.Snowcap:
            top = Block.Snow;
            fill = Block.Snow;
            fillDepth = 1;
            break;
        }

        blocks[index] = Block.Slate;
        for (let y = 1; y <= h; y++) {
          const depth = h - y;
          let id: number;
          if (depth === 0) id = top;
          else if (depth <= fillDepth) id = fill;
          else if (col.biome === Biome.Desert && depth <= 8) id = Block.Sandstone;
          else id = y < 11 + patch * 2 ? Block.Slate : Block.Stone;
          blocks[index + (y << 8)] = id;
        }

        if (h < SEA_LEVEL) {
          for (let y = h + 1; y < SEA_LEVEL; y++) blocks[index + (y << 8)] = Block.Water;
          if (this.lastTemperature < -0.3) blocks[index + ((SEA_LEVEL - 1) << 8)] = Block.Ice;
        }

        // Keep a solid roof under water so caves never open into the sea, and
        // keep caverns well below the surface so they do not turn the
        // landscape into one big pit.
        const carveLimit = h < SEA_LEVEL + 2 ? h - 5 : h;
        const cavernLimit = Math.min(carveLimit, h - CAVERN_ROOF);
        for (let y = 1; y <= carveLimit; y++) {
          if (this.isCarved(wx, y, wz, y <= cavernLimit)) blocks[index + (y << 8)] = Block.Air;
        }
      }
    }

    const cellX0 = Math.floor((baseX - TREE_MARGIN) / TREE_GRID);
    const cellX1 = Math.floor((baseX + CHUNK_SIZE - 1 + TREE_MARGIN) / TREE_GRID);
    const cellZ0 = Math.floor((baseZ - TREE_MARGIN) / TREE_GRID);
    const cellZ1 = Math.floor((baseZ + CHUNK_SIZE - 1 + TREE_MARGIN) / TREE_GRID);
    for (let cellZ = cellZ0; cellZ <= cellZ1; cellZ++) {
      for (let cellX = cellX0; cellX <= cellX1; cellX++) {
        const tree = this.treeInCell(cellX, cellZ);
        if (tree) this.placeTree(blocks, baseX, baseZ, tree);
      }
    }
  }

  private placeTree(blocks: Uint8Array, baseX: number, baseZ: number, tree: TreeSpec): void {
    const put = (wx: number, y: number, wz: number, id: number, onlyAir: boolean): void => {
      const lx = wx - baseX;
      const lz = wz - baseZ;
      if (lx < 0 || lx >= CHUNK_SIZE || lz < 0 || lz >= CHUNK_SIZE || y < 1 || y >= WORLD_HEIGHT) return;
      const i = (y << 8) | (lz << 4) | lx;
      if (onlyAir && blocks[i] !== Block.Air) return;
      blocks[i] = id;
    };
    const top = tree.base + tree.trunk - 1;

    switch (tree.kind) {
      case TREE_OAK:
      case TREE_MAPLE: {
        const leaf = tree.kind === TREE_OAK ? Block.Leaves : Block.MapleLeaves;
        for (let dy = -2; dy <= 1; dy++) {
          const r = dy <= -1 ? 2 : 1;
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              const corner = Math.abs(dx) === r && Math.abs(dz) === r;
              if (corner) {
                // The top layer is always a plus; the wide layers drop corners at random.
                if (dy === 1) continue;
                if (dy < 0 && hash2D(tree.x + dx, tree.z + dz + dy * 31, tree.seed) < 0.5) continue;
              }
              put(tree.x + dx, top + dy, tree.z + dz, leaf, true);
            }
          }
        }
        for (let y = tree.base; y <= top; y++) put(tree.x, y, tree.z, Block.Log, false);
        break;
      }
      case TREE_BIG_OAK: {
        const centre = top - 1;
        for (let dy = -3; dy <= 3; dy++) {
          for (let dz = -3; dz <= 3; dz++) {
            for (let dx = -3; dx <= 3; dx++) {
              const d = dx * dx + dz * dz + dy * dy * 1.6;
              const jitter = hash2D(tree.x + dx * 3 + dy, tree.z + dz * 5 - dy, tree.seed);
              if (d <= 9.5 + jitter * 3.2) put(tree.x + dx, centre + dy, tree.z + dz, Block.Leaves, true);
            }
          }
        }
        for (let y = tree.base; y <= centre; y++) put(tree.x, y, tree.z, Block.Log, false);
        break;
      }
      case TREE_PINE: {
        put(tree.x, top + 1, tree.z, Block.PineLeaves, true);
        put(tree.x, top + 2, tree.z, Block.PineLeaves, true);
        // Alternating narrow and wide whorls, widening towards the ground.
        for (let i = 0; top - i >= tree.base + 2; i++) {
          const r = i % 2 === 0 ? 1 : 2;
          const reach = r === 1 ? 1 : 3;
          for (let dz = -r; dz <= r; dz++) {
            for (let dx = -r; dx <= r; dx++) {
              if (Math.abs(dx) + Math.abs(dz) <= reach) {
                put(tree.x + dx, top - i, tree.z + dz, Block.PineLeaves, true);
              }
            }
          }
        }
        for (let y = tree.base; y <= top; y++) put(tree.x, y, tree.z, Block.PineLog, false);
        break;
      }
      default:
        for (let y = tree.base; y < tree.base + tree.trunk; y++) put(tree.x, y, tree.z, Block.Cactus, false);
    }
  }
}
