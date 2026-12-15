import * as THREE from 'three';
import { metaFor, type BlockId, type TileName } from './blocks';
import { noise2D } from './noise';

const TILE_PX = 16;
const ATLAS_COLS = 8;
const ATLAS_ROWS = 2;
const ATLAS_W = TILE_PX * ATLAS_COLS;
const ATLAS_H = TILE_PX * ATLAS_ROWS;

export const TILE_ORDER: readonly TileName[] = [
  'grassTop',
  'grassSide',
  'dirt',
  'stone',
  'sand',
  'woodSide',
  'woodTop',
  'leaves',
  'pineLeaves',
  'water',
  'snow',
  'bedrock',
  'sunstone',
  'tallGrass',
  'emberFlower',
];

export interface TileUv {
  readonly u0: number;
  readonly v0: number;
  readonly u1: number;
  readonly v1: number;
}

const uvByTile = new Map<TileName, TileUv>();
for (let i = 0; i < TILE_ORDER.length; i++) {
  const name = TILE_ORDER[i];
  if (!name) continue;
  const col = i % ATLAS_COLS;
  const row = Math.floor(i / ATLAS_COLS);
  const inset = 0.03;
  uvByTile.set(name, {
    u0: (col * TILE_PX + inset) / ATLAS_W,
    v0: (row * TILE_PX + inset) / ATLAS_H,
    u1: ((col + 1) * TILE_PX - inset) / ATLAS_W,
    v1: ((row + 1) * TILE_PX - inset) / ATLAS_H,
  });
}

export function uvForTile(name: TileName): TileUv {
  return uvByTile.get(name) ?? { u0: 0, v0: 0, u1: 0.1, v1: 0.1 };
}

type Rgb = readonly [number, number, number];

function hex(value: string): Rgb {
  const n = Number.parseInt(value.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shade(color: Rgb, factor: number): Rgb {
  const r = Math.max(0, Math.min(255, Math.round(color[0] * factor)));
  const g = Math.max(0, Math.min(255, Math.round(color[1] * factor)));
  const b = Math.max(0, Math.min(255, Math.round(color[2] * factor)));
  return [r, g, b];
}

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

class TilePainter {
  readonly data = new Uint8ClampedArray(TILE_PX * TILE_PX * 4);
  private readonly random: () => number;

  constructor(seed: number) {
    this.random = rng(seed);
  }

  rand(): number {
    return this.random();
  }

  set(x: number, y: number, color: Rgb, alpha = 255): void {
    if (x < 0 || x >= TILE_PX || y < 0 || y >= TILE_PX) return;
    const i = (y * TILE_PX + x) * 4;
    this.data[i] = color[0];
    this.data[i + 1] = color[1];
    this.data[i + 2] = color[2];
    this.data[i + 3] = alpha;
  }

  clearPixel(x: number, y: number): void {
    if (x < 0 || x >= TILE_PX || y < 0 || y >= TILE_PX) return;
    const i = (y * TILE_PX + x) * 4;
    this.data[i] = 0;
    this.data[i + 1] = 0;
    this.data[i + 2] = 0;
    this.data[i + 3] = 0;
  }

  fill(color: Rgb): void {
    for (let y = 0; y < TILE_PX; y++) for (let x = 0; x < TILE_PX; x++) this.set(x, y, color);
  }

  rect(x: number, y: number, w: number, h: number, color: Rgb, alpha = 255): void {
    for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) this.set(xx, yy, color, alpha);
  }
}

const P = {
  grass: hex('#73b65a'),
  grassLight: hex('#8cc96c'),
  grassBright: hex('#b0db85'),
  grassDark: hex('#58994e'),
  grassDeep: hex('#417a40'),
  dirt: hex('#94613f'),
  dirtLight: hex('#a9714a'),
  dirtDark: hex('#7a4e34'),
  dirtDeep: hex('#633d29'),
  stone: hex('#7d9094'),
  stoneLight: hex('#94a6a7'),
  stoneDark: hex('#65777d'),
  stoneDeep: hex('#4e6067'),
  sand: hex('#e0c482'),
  sandLight: hex('#efd79a'),
  sandDark: hex('#c7a769'),
  sandDeep: hex('#ad8b54'),
  bark: hex('#7d583b'),
  barkLight: hex('#966b48'),
  barkDark: hex('#5c3f2c'),
  barkDeep: hex('#473022'),
  leaf: hex('#58a87c'),
  leafLight: hex('#7bc894'),
  leafDark: hex('#438a6a'),
  leafDeep: hex('#33715d'),
  leafGold: hex('#edc873'),
  pine: hex('#3b897b'),
  pineLight: hex('#58a997'),
  pineDark: hex('#2c6b66'),
  pineDeep: hex('#205257'),
  snow: hex('#eef4ef'),
  snowShade: hex('#d4e2e3'),
  snowBlue: hex('#bcd2d9'),
  snowBright: hex('#ffffff'),
  bedrock: hex('#39434a'),
  bedrockDark: hex('#283137'),
  bedrockLight: hex('#4d5960'),
  sunRock: hex('#5e4a3c'),
  sunRockDark: hex('#47372e'),
  sunAmber: hex('#ffc766'),
  sunGlow: hex('#ffe9a6'),
  sunOrange: hex('#e98f40'),
  water: hex('#3b9fb7'),
  waterLight: hex('#63c6d3'),
  waterDark: hex('#2b809c'),
  stem: hex('#4a8f4f'),
  stemDark: hex('#346c3f'),
} as const;

function paintGrassTop(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.42, y * 0.42, 11);
      const r = p.rand();
      let c: Rgb;
      if (n > 0.22) c = P.grassLight;
      else if (n < -0.25) c = P.grassDark;
      else c = P.grass;
      if (r < 0.075) c = P.grassBright;
      else if (r > 0.955) c = P.grassDeep;
      p.set(x, y, c);
    }
  }
  // Tiny sunlit blades for a hand-painted pixel feel.
  for (const [x, y] of [
    [3, 4],
    [10, 2],
    [12, 11],
    [6, 13],
    [14, 7],
  ] as const) {
    p.set(x, y, P.grassBright);
    if (x + 1 < TILE_PX) p.set(x + 1, y, P.grassLight);
  }
}

function paintDirt(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.5 + 4, y * 0.5 - 2, 23);
      const r = p.rand();
      let c: Rgb = P.dirt;
      if (n > 0.2) c = P.dirtLight;
      else if (n < -0.22) c = P.dirtDark;
      if (r < 0.06) c = P.dirtLight;
      else if (r > 0.95) c = P.dirtDeep;
      p.set(x, y, c);
    }
  }
  // Pebbles
  for (const [x, y] of [
    [4, 5],
    [11, 10],
    [7, 12],
  ] as const) {
    p.set(x, y, P.dirtDeep);
    p.set(x + 1, y, P.dirtDark);
  }
}

function paintGrassSide(p: TilePainter): void {
  paintDirt(p);
  for (let x = 0; x < TILE_PX; x++) {
    const fringe = 3 + Math.floor(p.rand() * 3);
    for (let y = 0; y < fringe; y++) {
      let c: Rgb = y < 2 ? P.grass : y === 2 ? P.grass : P.grassDark;
      if (y === 0 && p.rand() < 0.3) c = P.grassLight;
      if (y === fringe - 1) c = P.grassDark;
      p.set(x, y, c);
    }
    if (p.rand() < 0.35) p.set(x, fringe, P.grassDeep);
  }
  // A couple of bright top flecks.
  p.set(4, 0, P.grassBright);
  p.set(11, 1, P.grassLight);
}

function paintStone(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.38 + 9, y * 0.38 - 3, 37);
      const r = p.rand();
      let c: Rgb = P.stone;
      if (n > 0.2) c = P.stoneLight;
      else if (n < -0.2) c = P.stoneDark;
      if (r < 0.05) c = P.stoneLight;
      else if (r > 0.95) c = P.stoneDeep;
      p.set(x, y, c);
    }
  }
  // Cracks
  for (let i = 0; i < 5; i++) {
    const x = 4 + i;
    const y = 5 + Math.floor(i * 0.8);
    p.set(x, y, P.stoneDeep);
    p.set(x, y + 1, P.stoneDark);
  }
  for (let i = 0; i < 4; i++) p.set(10 + i, 11 - Math.floor(i * 0.5), P.stoneDark);
}

function paintSand(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.35, y * 0.6 + 7, 51);
      const wind = Math.sin((x + y * 2.1) * 0.55);
      const r = p.rand();
      let c: Rgb = P.sand;
      if (n + wind * 0.18 > 0.18) c = P.sandLight;
      else if (n + wind * 0.18 < -0.25) c = P.sandDark;
      if (r < 0.045) c = P.sandLight;
      else if (r > 0.96) c = P.sandDeep;
      p.set(x, y, c);
    }
  }
}

function paintWoodSide(p: TilePainter): void {
  for (let x = 0; x < TILE_PX; x++) {
    const stripe = Math.sin(x * 1.55) * 0.5 + 0.5;
    for (let y = 0; y < TILE_PX; y++) {
      const brk = noise2D(x * 0.8 + 2, y * 0.32, 61);
      let c: Rgb;
      if (stripe > 0.68) c = P.barkDark;
      else if (stripe > 0.42) c = brk > 0 ? P.bark : P.barkDark;
      else c = brk > 0.15 ? P.barkLight : P.bark;
      if (p.rand() > 0.94) c = P.barkDeep;
      if (x === 5 && y > 2 && y < 8) c = P.barkDeep;
      p.set(x, y, c);
    }
  }
  // Small knot
  p.set(11, 6, P.barkDeep);
  p.set(12, 6, P.barkDark);
  p.set(11, 7, P.barkDark);
  p.set(12, 7, P.barkDeep);
  p.set(11, 8, P.barkDeep);
}

function paintWoodTop(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const d = Math.hypot(x - 7.5, y - 7.5);
      if (x === 0 || y === 0 || x === 15 || y === 15) {
        p.set(x, y, P.barkDark);
        continue;
      }
      const ring = Math.floor(d) % 2;
      let c: Rgb = ring === 0 ? P.barkLight : P.bark;
      if (d > 6.2) c = P.barkDark;
      if (d < 1.6) c = P.barkDeep;
      if (p.rand() > 0.93) c = P.barkDark;
      p.set(x, y, c);
    }
  }
}

function paintLeaves(p: TilePainter, palette: {
  base: Rgb;
  light: Rgb;
  dark: Rgb;
  deep: Rgb;
  accent?: Rgb;
  seed: number;
}): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.5 + 3, y * 0.5 - 9, palette.seed);
      const cell = ((x >> 1) + (y >> 1) * 3) % 5;
      let c: Rgb = palette.base;
      if (n > 0.18) c = palette.light;
      else if (n < -0.18) c = palette.dark;
      if (cell === 0 && p.rand() < 0.4) c = palette.dark;
      if (cell === 3 && p.rand() < 0.28) c = palette.light;
      if (p.rand() > 0.955) c = palette.deep;
      if (palette.accent && p.rand() < 0.035) c = palette.accent;
      p.set(x, y, c);
    }
  }
  // Subtle dark leaf-cluster notches.
  for (const [x, y] of [
    [3, 4],
    [4, 4],
    [3, 5],
    [10, 9],
    [11, 9],
    [10, 10],
    [12, 3],
    [6, 12],
  ] as const) {
    p.set(x, y, palette.deep);
  }
}

function paintPineLeaves(p: TilePainter): void {
  paintLeaves(p, {
    base: P.pine,
    light: P.pineLight,
    dark: P.pineDark,
    deep: P.pineDeep,
    accent: P.snowShade,
    seed: 79,
  });
  // Diagonal needle strokes.
  for (let i = 0; i < 5; i++) {
    p.set(2 + i * 2, 2 + i, P.pineLight);
    p.set(11 - i, 12 - i, P.pineDeep);
  }
}

function paintSnow(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.4, y * 0.4 + 5, 83);
      const r = p.rand();
      let c: Rgb = P.snow;
      if (n < -0.22) c = P.snowShade;
      else if (n > 0.25) c = P.snowBright;
      if (r < 0.05) c = P.snowBlue;
      p.set(x, y, c);
    }
  }
  for (const [x, y] of [
    [4, 5],
    [11, 3],
    [7, 11],
    [13, 12],
  ] as const) {
    p.set(x, y, P.snowBright);
  }
}

function paintBedrock(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.55 + 2, y * 0.55 + 8, 97);
      const r = p.rand();
      let c: Rgb = P.bedrock;
      if (n > 0.18) c = P.bedrockLight;
      else if (n < -0.18) c = P.bedrockDark;
      if (r > 0.9) c = P.bedrockDark;
      p.set(x, y, c);
    }
  }
  p.rect(3, 4, 4, 1, P.bedrockLight);
  p.rect(9, 10, 3, 2, P.bedrockDark);
}

function paintSunstone(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.48 + 6, y * 0.48 - 2, 109);
      let c: Rgb = P.sunRock;
      if (n > 0.2) c = shade(P.sunRock, 1.18);
      else if (n < -0.2) c = P.sunRockDark;
      // Glowing crystal vein winding through the rock.
      const vein = Math.abs(y - 8 - Math.sin(x * 0.7) * 3.2);
      if (vein < 1.5 && x > 1 && x < 14) {
        c = vein < 0.7 ? P.sunGlow : P.sunAmber;
        if (p.rand() < 0.18) c = P.sunOrange;
      } else if (p.rand() < 0.06) {
        c = P.sunAmber;
      }
      p.set(x, y, c);
    }
  }
  p.set(7, 7, P.sunGlow);
  p.set(8, 8, P.sunGlow);
  p.set(4, 10, P.sunAmber);
  p.set(12, 5, P.sunAmber);
}

function paintWaterTile(p: TilePainter): void {
  for (let y = 0; y < TILE_PX; y++) {
    for (let x = 0; x < TILE_PX; x++) {
      const n = noise2D(x * 0.35, y * 0.5, 127);
      let c: Rgb = P.water;
      if (n > 0.2) c = P.waterLight;
      else if (n < -0.25) c = P.waterDark;
      p.set(x, y, c);
    }
  }
  for (let x = 1; x < 14; x += 3) {
    p.set(x, 4, P.waterLight);
    p.set(x + 1, 4, P.waterLight);
    p.set(x, 11, P.waterLight);
  }
}

function paintTallGrass(p: TilePainter): void {
  for (let i = 0; i < p.data.length; i += 4) p.data[i + 3] = 0;
  const blades: ReadonlyArray<readonly [number, number, number]> = [
    [3, 15, 8],
    [5, 15, 11],
    [7, 15, 6],
    [9, 15, 10],
    [11, 15, 7],
    [13, 15, 9],
  ];
  for (const [bx, by, h] of blades) {
    for (let i = 0; i < h; i++) {
      const y = by - i;
      const bend = i > h * 0.55 ? (bx < 8 ? -1 : 1) * Math.floor((i - h * 0.55) / 2.2) : 0;
      const x = bx + bend;
      const c = i > h - 2 ? P.grassDeep : i > h * 0.5 ? P.grass : P.grassLight;
      p.set(x, y, c);
      if (i < h * 0.35) p.set(x + 1, y, P.grassDark);
    }
  }
  p.set(7, 6, P.grassBright);
  p.set(12, 5, P.grassBright);
}

function paintEmberFlower(p: TilePainter): void {
  for (let i = 0; i < p.data.length; i += 4) p.data[i + 3] = 0;
  // Stem
  for (let y = 8; y < 16; y++) {
    p.set(7, y, P.stem);
    p.set(8, y, P.stemDark);
  }
  // Leaves
  p.set(5, 12, P.stem);
  p.set(6, 12, P.grass);
  p.set(9, 13, P.grass);
  p.set(10, 12, P.stem);
  p.set(6, 11, P.stemDark);
  p.set(9, 11, P.stemDark);
  // Blossom: warm amber petals with a bright heart.
  const petal = hex('#f39a47');
  const petalLight = hex('#ffd06e');
  const petalDeep = hex('#d96f3d');
  const heart = hex('#fff0b8');
  for (const [x, y, c] of [
    [6, 5, petal],
    [7, 4, petalLight],
    [8, 4, petalLight],
    [9, 5, petal],
    [5, 6, petalDeep],
    [6, 6, petal],
    [7, 6, petalLight],
    [8, 6, petal],
    [9, 6, petalDeep],
    [6, 7, petal],
    [7, 7, heart],
    [8, 7, heart],
    [9, 7, petal],
    [7, 8, petalDeep],
    [8, 8, petalDeep],
  ] as const) {
    p.set(x, y, c);
  }
}

function makeTileCanvas(painter: TilePainter): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_PX;
  canvas.height = TILE_PX;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('2D canvas unavailable');
  ctx.putImageData(new ImageData(painter.data, TILE_PX, TILE_PX), 0, 0);
  return canvas;
}

export interface ArtPack {
  readonly atlasCanvas: HTMLCanvasElement;
  readonly atlasTexture: THREE.CanvasTexture;
  readonly tileCanvases: ReadonlyMap<TileName, HTMLCanvasElement>;
  createBlockIcon(block: BlockId): HTMLCanvasElement;
}

export function createArtPack(): ArtPack {
  const painters: Record<TileName, TilePainter> = {
    grassTop: new TilePainter(101),
    grassSide: new TilePainter(103),
    dirt: new TilePainter(107),
    stone: new TilePainter(109),
    sand: new TilePainter(113),
    woodSide: new TilePainter(127),
    woodTop: new TilePainter(131),
    leaves: new TilePainter(137),
    pineLeaves: new TilePainter(139),
    water: new TilePainter(149),
    snow: new TilePainter(151),
    bedrock: new TilePainter(157),
    sunstone: new TilePainter(163),
    tallGrass: new TilePainter(167),
    emberFlower: new TilePainter(173),
  };

  paintGrassTop(painters.grassTop);
  paintGrassSide(painters.grassSide);
  paintDirt(painters.dirt);
  paintStone(painters.stone);
  paintSand(painters.sand);
  paintWoodSide(painters.woodSide);
  paintWoodTop(painters.woodTop);
  paintLeaves(painters.leaves, {
    base: P.leaf,
    light: P.leafLight,
    dark: P.leafDark,
    deep: P.leafDeep,
    accent: P.leafGold,
    seed: 73,
  });
  paintPineLeaves(painters.pineLeaves);
  paintWaterTile(painters.water);
  paintSnow(painters.snow);
  paintBedrock(painters.bedrock);
  paintSunstone(painters.sunstone);
  paintTallGrass(painters.tallGrass);
  paintEmberFlower(painters.emberFlower);

  const tileCanvases = new Map<TileName, HTMLCanvasElement>();
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = ATLAS_W;
  atlasCanvas.height = ATLAS_H;
  const atlasCtx = atlasCanvas.getContext('2d');
  if (!atlasCtx) throw new Error('2D canvas unavailable');
  atlasCtx.imageSmoothingEnabled = false;

  for (let i = 0; i < TILE_ORDER.length; i++) {
    const name = TILE_ORDER[i];
    if (!name) continue;
    const tile = makeTileCanvas(painters[name]);
    tileCanvases.set(name, tile);
    const col = i % ATLAS_COLS;
    const row = Math.floor(i / ATLAS_COLS);
    atlasCtx.drawImage(tile, col * TILE_PX, row * TILE_PX);
  }

  const atlasTexture = new THREE.CanvasTexture(atlasCanvas);
  atlasTexture.flipY = false;
  atlasTexture.magFilter = THREE.NearestFilter;
  atlasTexture.minFilter = THREE.NearestFilter;
  atlasTexture.generateMipmaps = false;
  atlasTexture.colorSpace = THREE.SRGBColorSpace;
  atlasTexture.needsUpdate = true;

  const createBlockIcon = (block: BlockId): HTMLCanvasElement => {
    const meta = metaFor(block);
    const canvas = document.createElement('canvas');
    canvas.width = 64;
    canvas.height = 64;
    const ctx = canvas.getContext('2d');
    if (!ctx) return canvas;
    ctx.imageSmoothingEnabled = false;

    const top = tileCanvases.get(meta.tiles.top);
    const left = tileCanvases.get(meta.tiles.side);
    const right = tileCanvases.get(meta.tiles.side);
    const k = 1.25;
    const topY = 8;

    // Isometric cube: top diamond (32,topY) -> (52,topY+10) -> (32,topY+20) -> (12,topY+10).
    if (top) {
      ctx.save();
      ctx.transform(k, k * 0.5, -k, k * 0.5, 32, topY);
      ctx.drawImage(top, 0, 0);
      ctx.restore();
    }
    // Left face, hanging from the left edge of the top diamond.
    if (left) {
      ctx.save();
      ctx.transform(k, k * 0.5, 0, k, 12, topY + 10);
      ctx.drawImage(left, 0, 0);
      ctx.fillStyle = 'rgba(10, 24, 30, 0.12)';
      ctx.fillRect(0, 0, 16, 16);
      ctx.restore();
    }
    // Right face, hanging from the right edge.
    if (right) {
      ctx.save();
      ctx.transform(k, -k * 0.5, 0, k, 32, topY + 20);
      ctx.drawImage(right, 0, 0);
      ctx.fillStyle = 'rgba(10, 24, 30, 0.3)';
      ctx.fillRect(0, 0, 16, 16);
      ctx.restore();
    }
    return canvas;
  };

  return { atlasCanvas, atlasTexture, tileCanvases, createBlockIcon };
}
