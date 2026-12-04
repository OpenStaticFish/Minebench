/**
 * Procedural 16x16 block textures.
 *
 * Every tile is painted in code from a seeded PRNG, so the game ships no image
 * assets at all. `generateTiles()` returns raw RGBA pixels (row 0 = top) that
 * both the WebGL texture array and the UI block icons are built from.
 */
import { mulberry32 } from './noise';

export const TILE_SIZE = 16;

/** Texture layer indices. Each block face names one of these. */
export const Tex = {
  GrassTop: 0,
  GrassSide: 1,
  Dirt: 2,
  Stone: 3,
  Sand: 4,
  Gravel: 5,
  LogSide: 6,
  LogTop: 7,
  Leaves: 8,
  Planks: 9,
  Brick: 10,
  Glass: 11,
  Water: 12,
  Snow: 13,
  SnowGrassSide: 14,
  PineLogSide: 15,
  PineLogTop: 16,
  PineLeaves: 17,
  SandstoneSide: 18,
  SandstoneTop: 19,
  Ice: 20,
  CactusSide: 21,
  CactusTop: 22,
  StoneBricks: 23,
  Slate: 24,
  MapleLeaves: 25,
} as const;

export const TILE_COUNT = 26;

type RGB = readonly [number, number, number];
type Rng = () => number;

const rgb = (hex: number): RGB => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

/** Colours are listed light-to-dark where that makes sense. */
const PALETTE = {
  grass: [rgb(0x7cc257), rgb(0x6fb24c), rgb(0x5fa043), rgb(0x4c8738)],
  dirt: [rgb(0x936446), rgb(0x85583a), rgb(0x774c32), rgb(0x69412a)],
  stone: [rgb(0x979da6), rgb(0x8b919a), rgb(0x7f858e), rgb(0x6f757e)],
  sand: [rgb(0xeddcab), rgb(0xe4d19d), rgb(0xdac68f), rgb(0xcfba82)],
  gravel: [rgb(0xa39e99), rgb(0x9a938c), rgb(0x8f8a86), rgb(0x77726e), rgb(0x6a6561)],
  log: [rgb(0x7f5c38), rgb(0x6e4e2e), rgb(0x5c3f24), rgb(0x4d341e)],
  logRing: [rgb(0xc9a56c), rgb(0xb8935a), rgb(0x9c7a47)],
  leaves: [rgb(0x62ad45), rgb(0x4f9a3a), rgb(0x3f8430), rgb(0x35742a)],
  planks: [rgb(0xd2aa6c), rgb(0xc49a5c), rgb(0xb08648), rgb(0x8f6a38)],
  brick: [rgb(0xc4634a), rgb(0xb5553c), rgb(0xa04932), rgb(0x8f3f2b)],
  mortar: rgb(0xd9cdbd),
  glassFrame: rgb(0xeaf7fa),
  glassFill: rgb(0xcfeaf2),
  water: [rgb(0x47a8d8), rgb(0x3899cc), rgb(0x2f8fc4), rgb(0x2a84b8)],
  snow: [rgb(0xffffff), rgb(0xf4f7fb), rgb(0xe6ecf4), rgb(0xd3deec)],
  pineLog: [rgb(0x5d4029), rgb(0x4f3622), rgb(0x43301f), rgb(0x38271a)],
  pineRing: [rgb(0xb88e5c), rgb(0xa67c4e), rgb(0x8c6640)],
  pineLeaves: [rgb(0x3b7d58), rgb(0x2f6b4a), rgb(0x255a3e), rgb(0x1f4d35)],
  ice: [rgb(0xd6eefb), rgb(0xbfe2f6), rgb(0xa9d4ee), rgb(0x8fc3e6)],
  cactus: [rgb(0x5aa653), rgb(0x4f9a4a), rgb(0x458c42), rgb(0x3a7a39)],
  cactusSpine: rgb(0xe8e2b0),
  slate: [rgb(0x59626e), rgb(0x4d5560), rgb(0x434a55), rgb(0x3a404a)],
  maple: [rgb(0xe8953a), rgb(0xd9772b), rgb(0xc45f22), rgb(0xa94a1c)],
} as const;

class Tile {
  readonly data = new Uint8ClampedArray(TILE_SIZE * TILE_SIZE * 4);

  set(x: number, y: number, color: RGB, alpha = 255): void {
    const i = (((y & 15) << 4) | (x & 15)) << 2;
    this.data[i] = color[0];
    this.data[i + 1] = color[1];
    this.data[i + 2] = color[2];
    this.data[i + 3] = alpha;
  }

  clear(x: number, y: number): void {
    this.data[(((y & 15) << 4) | (x & 15)) << 2 | 3] = 0;
  }

  /** Fill with a weighted random palette choice per pixel. */
  speckle(colors: readonly RGB[], weights: readonly number[], rng: Rng): void {
    const total = weights.reduce((a, b) => a + b, 0);
    for (let y = 0; y < TILE_SIZE; y++) {
      for (let x = 0; x < TILE_SIZE; x++) {
        let r = rng() * total;
        let chosen = colors[colors.length - 1];
        for (let i = 0; i < colors.length; i++) {
          r -= weights[i];
          if (r <= 0) {
            chosen = colors[i];
            break;
          }
        }
        this.set(x, y, chosen);
      }
    }
  }
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Smooth value noise that wraps every `cells` pixels, so tiles stay seamless. */
function tileNoise(rng: Rng, cells: number): (x: number, y: number) => number {
  const lattice = new Float32Array(cells * cells);
  for (let i = 0; i < lattice.length; i++) lattice[i] = rng();
  const scale = cells / TILE_SIZE;
  return (x, y) => {
    const fx = x * scale;
    const fy = y * scale;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const tx = fx - x0;
    const ty = fy - y0;
    const sx = tx * tx * (3 - 2 * tx);
    const sy = ty * ty * (3 - 2 * ty);
    const xa = x0 % cells;
    const xb = (x0 + 1) % cells;
    const ya = (y0 % cells) * cells;
    const yb = ((y0 + 1) % cells) * cells;
    return lerp(lerp(lattice[ya + xa], lattice[ya + xb], sx), lerp(lattice[yb + xa], lattice[yb + xb], sx), sy);
  };
}

const int = (rng: Rng, n: number): number => Math.floor(rng() * n);

/**
 * Ragged band of `colors` hanging from the top edge over an existing tile.
 * The palette runs light-to-dark; the lowest pixel of the band is the darkest.
 */
function raggedTop(tile: Tile, colors: readonly RGB[], rng: Rng, depth: number): void {
  for (let x = 0; x < TILE_SIZE; x++) {
    const d = depth + (rng() < 0.45 ? 1 : 0) + (rng() < 0.2 ? 1 : 0);
    for (let y = 0; y < d; y++) {
      tile.set(x, y, y === d - 1 ? colors[3] : colors[int(rng, 3)]);
    }
  }
}

function paintGrassTop(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.grass, [2, 4, 5, 1.5], rng);
  for (let i = 0; i < 10; i++) tile.set(int(rng, 16), int(rng, 16), PALETTE.grass[0]);
}

function paintDirt(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.dirt, [2, 5, 3, 1.5], rng);
}

function paintGrassSide(tile: Tile, rng: Rng): void {
  paintDirt(tile, rng);
  raggedTop(tile, PALETTE.grass, rng, 5);
}

function paintStone(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.stone, [2, 5, 3, 1.2], rng);
  for (let i = 0; i < 5; i++) {
    const x = int(rng, 16);
    const y = int(rng, 16);
    const len = 2 + int(rng, 3);
    for (let k = 0; k < len; k++) tile.set(x + k, y + (rng() < 0.3 ? 1 : 0), PALETTE.stone[3]);
  }
  for (let i = 0; i < 4; i++) tile.set(int(rng, 16), int(rng, 16), PALETTE.stone[0]);
}

function paintSand(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.sand, [2, 5, 3, 1], rng);
}

/** Cellular pebbles: each pixel takes the colour of its nearest seed point. */
function paintGravel(tile: Tile, rng: Rng): void {
  const points: { x: number; y: number; color: RGB }[] = [];
  for (let i = 0; i < 13; i++) {
    points.push({ x: rng() * 16, y: rng() * 16, color: PALETTE.gravel[int(rng, PALETTE.gravel.length)] });
  }
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      let best = Infinity;
      let second = Infinity;
      let color: RGB = PALETTE.gravel[2];
      for (const p of points) {
        let dx = Math.abs(x + 0.5 - p.x);
        let dy = Math.abs(y + 0.5 - p.y);
        if (dx > 8) dx = 16 - dx;
        if (dy > 8) dy = 16 - dy;
        const d = Math.hypot(dx, dy);
        if (d < best) {
          second = best;
          best = d;
          color = p.color;
        } else if (d < second) {
          second = d;
        }
      }
      tile.set(x, y, second - best < 0.9 ? PALETTE.gravel[4] : color);
    }
  }
}

function paintBark(tile: Tile, rng: Rng, colors: readonly RGB[]): void {
  for (let x = 0; x < 16; x++) {
    const tone = colors[rng() < 0.55 ? 1 : rng() < 0.6 ? 2 : 0];
    const groove = rng() < 0.22;
    for (let y = 0; y < 16; y++) {
      tile.set(x, y, groove || rng() < 0.12 ? colors[3] : tone);
    }
  }
}

function paintLogTop(tile: Tile, rng: Rng, bark: readonly RGB[], rings: readonly RGB[]): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      if (d > 6.6) {
        tile.set(x, y, rng() < 0.5 ? bark[3] : bark[2]);
      } else if (d < 1) {
        tile.set(x, y, rings[2]);
      } else {
        tile.set(x, y, rings[Math.floor(d) % 2 === 0 ? 0 : 1]);
      }
    }
  }
}

/** Leaf clusters with transparent gaps so canopies read as foliage, not cubes. */
function paintLeaves(tile: Tile, rng: Rng, colors: readonly RGB[], holeThreshold: number, cells: number): void {
  const tone = tileNoise(rng, cells);
  const gaps = tileNoise(rng, cells);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const t = tone(x, y) + (rng() - 0.5) * 0.25;
      const color = t < 0.38 ? colors[3] : t < 0.58 ? colors[2] : t < 0.78 ? colors[1] : colors[0];
      tile.set(x, y, color);
      if (gaps(x, y) < holeThreshold) tile.clear(x, y);
    }
  }
}

function paintPlanks(tile: Tile, rng: Rng): void {
  const joints: number[] = [];
  for (let board = 0; board < 4; board++) joints.push(int(rng, 16));
  for (let y = 0; y < 16; y++) {
    const board = y >> 2;
    const joint = joints[board];
    for (let x = 0; x < 16; x++) {
      let color: RGB;
      if ((y & 3) === 3 || x === joint) {
        color = PALETTE.planks[3];
      } else {
        // Each board shifts tone at its butt joint so the seams stay readable.
        const base = PALETTE.planks[(board + (x > joint ? 1 : 0)) % 3];
        const r = rng();
        color = r < 0.14 ? PALETTE.planks[2] : r < 0.24 ? PALETTE.planks[0] : base;
      }
      tile.set(x, y, color);
    }
  }
}

function paintBrick(tile: Tile, rng: Rng): void {
  for (let y = 0; y < 16; y++) {
    const row = y >> 2;
    const offset = (row & 1) * 4;
    for (let x = 0; x < 16; x++) {
      const cell = (x + offset) & 15;
      if ((y & 3) === 3 || (cell & 7) === 7) {
        tile.set(x, y, PALETTE.mortar);
      } else {
        // Two bricks per row, so a fixed per-brick tone reads as fired clay.
        const brickIndex = row * 2 + ((x + offset) >> 3);
        const tone = PALETTE.brick[(brickIndex * 5 + row) % 3];
        tile.set(x, y, rng() < 0.12 ? PALETTE.brick[3] : tone);
      }
    }
  }
}

function paintGlass(tile: Tile): void {
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const edge = x === 0 || y === 0 || x === 15 || y === 15;
      tile.set(x, y, edge ? PALETTE.glassFrame : PALETTE.glassFill, edge ? 255 : 70);
    }
  }
  const streaks: readonly (readonly [number, number])[] = [
    [3, 5], [4, 4], [5, 3], [10, 12], [11, 11], [12, 10], [11, 4], [12, 3], [5, 11],
  ];
  for (const [x, y] of streaks) tile.set(x, y, PALETTE.glassFrame, 235);
}

function paintWater(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.water, [1.5, 3, 5, 1], rng);
  for (const y of [3, 8, 13]) {
    const x0 = int(rng, 16);
    const len = 3 + int(rng, 4);
    for (let k = 0; k < len; k++) tile.set(x0 + k, y, PALETTE.water[0]);
  }
}

function paintSnow(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.snow, [2, 5, 3, 1], rng);
}

function paintSnowGrassSide(tile: Tile, rng: Rng): void {
  paintDirt(tile, rng);
  raggedTop(tile, PALETTE.snow, rng, 11);
}

function paintSandstoneSide(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.sand, [2, 5, 3, 0.6], rng);
  for (const y of [4, 9, 13]) {
    for (let x = 0; x < 16; x++) {
      if (rng() < 0.82) tile.set(x, y + (rng() < 0.15 ? 1 : 0), PALETTE.sand[3]);
    }
  }
  for (let x = 0; x < 16; x++) {
    tile.set(x, 0, PALETTE.sand[0]);
    tile.set(x, 15, PALETTE.sand[3]);
  }
}

function paintSandstoneTop(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.sand, [1, 6, 2, 0.4], rng);
  for (let i = 0; i < 16; i++) {
    tile.set(i, 0, PALETTE.sand[3]);
    tile.set(i, 15, PALETTE.sand[3]);
    tile.set(0, i, PALETTE.sand[3]);
    tile.set(15, i, PALETTE.sand[3]);
  }
}

function paintIce(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.ice, [1, 3, 5, 2], rng);
  for (let i = 0; i < 3; i++) {
    const x0 = int(rng, 16);
    const y0 = int(rng, 16);
    const len = 4 + int(rng, 3);
    for (let k = 0; k < len; k++) tile.set(x0 + k, y0 - k, PALETTE.ice[0]);
  }
}

function paintCactusSide(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.cactus, [1, 5, 3, 0.5], rng);
  for (let x = 1; x < 16; x += 4) {
    for (let y = 0; y < 16; y++) {
      tile.set(x, y, (y & 3) === 0 ? PALETTE.cactusSpine : PALETTE.cactus[3]);
    }
  }
}

function paintCactusTop(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.cactus, [1, 5, 3, 0.5], rng);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 16; x++) {
      const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      if (d > 6.6) tile.set(x, y, PALETTE.cactus[3]);
      else if (d > 2 && d < 3.6) tile.set(x, y, PALETTE.cactus[2]);
      else if (d < 1) tile.set(x, y, PALETTE.cactusSpine);
    }
  }
}

function paintStoneBricks(tile: Tile, rng: Rng): void {
  for (let y = 0; y < 16; y++) {
    const row = y >> 3;
    const offset = (row & 1) * 8;
    for (let x = 0; x < 16; x++) {
      const cell = (x + offset) & 15;
      if ((y & 7) === 7 || cell === 15) {
        tile.set(x, y, PALETTE.stone[3]);
      } else {
        const base = PALETTE.stone[(row + (cell >> 3)) % 3 === 0 ? 1 : row === 0 ? 2 : 0];
        tile.set(x, y, rng() < 0.2 ? PALETTE.stone[2] : base);
      }
    }
  }
}

function paintSlate(tile: Tile, rng: Rng): void {
  tile.speckle(PALETTE.slate, [2, 5, 3, 1], rng);
  for (const y of [2, 7, 11, 14]) {
    const x0 = int(rng, 16);
    const len = 6 + int(rng, 8);
    for (let k = 0; k < len; k++) tile.set(x0 + k, y, PALETTE.slate[3]);
  }
}

/** Paint every tile. The returned arrays are indexed by `Tex` values. */
export function generateTiles(): Uint8ClampedArray[] {
  const tiles: Uint8ClampedArray[] = [];
  const paint = (index: number, painter: (tile: Tile, rng: Rng) => void): void => {
    const tile = new Tile();
    painter(tile, mulberry32(0x9e3779b1 + index * 7919));
    tiles[index] = tile.data;
  };

  paint(Tex.GrassTop, paintGrassTop);
  paint(Tex.GrassSide, paintGrassSide);
  paint(Tex.Dirt, paintDirt);
  paint(Tex.Stone, paintStone);
  paint(Tex.Sand, paintSand);
  paint(Tex.Gravel, paintGravel);
  paint(Tex.LogSide, (t, r) => paintBark(t, r, PALETTE.log));
  paint(Tex.LogTop, (t, r) => paintLogTop(t, r, PALETTE.log, PALETTE.logRing));
  paint(Tex.Leaves, (t, r) => paintLeaves(t, r, PALETTE.leaves, 0.27, 5));
  paint(Tex.Planks, paintPlanks);
  paint(Tex.Brick, paintBrick);
  paint(Tex.Glass, (t) => paintGlass(t));
  paint(Tex.Water, paintWater);
  paint(Tex.Snow, paintSnow);
  paint(Tex.SnowGrassSide, paintSnowGrassSide);
  paint(Tex.PineLogSide, (t, r) => paintBark(t, r, PALETTE.pineLog));
  paint(Tex.PineLogTop, (t, r) => paintLogTop(t, r, PALETTE.pineLog, PALETTE.pineRing));
  paint(Tex.PineLeaves, (t, r) => paintLeaves(t, r, PALETTE.pineLeaves, 0.24, 4));
  paint(Tex.SandstoneSide, paintSandstoneSide);
  paint(Tex.SandstoneTop, paintSandstoneTop);
  paint(Tex.Ice, paintIce);
  paint(Tex.CactusSide, paintCactusSide);
  paint(Tex.CactusTop, paintCactusTop);
  paint(Tex.StoneBricks, paintStoneBricks);
  paint(Tex.Slate, paintSlate);
  paint(Tex.MapleLeaves, (t, r) => paintLeaves(t, r, PALETTE.maple, 0.27, 5));

  return tiles;
}
