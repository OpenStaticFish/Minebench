/**
 * Small deterministic noise toolkit used by terrain generation.
 * Everything is integer-hash based, so a given (seed, x, z) always produces
 * the same result regardless of chunk generation order.
 */

function mix32(h: number): number {
  let n = h | 0;
  n = Math.imul(n ^ (n >>> 16), 0x7feb352d);
  n = Math.imul(n ^ (n >>> 15), 0x846ca68b);
  return (n ^ (n >>> 16)) >>> 0;
}

export function hash2i(x: number, y: number, seed: number): number {
  const h =
    Math.imul(x | 0, 0x1f123bb5) ^
    Math.imul(y | 0, 0x5f356495) ^
    Math.imul(seed | 0, 0x27d4eb2d);
  return mix32(h);
}

/** Uniform value in [0, 1) for an integer lattice point. */
export function hash2(x: number, y: number, seed: number): number {
  return hash2i(x, y, seed) / 4294967296;
}

export function hash3i(x: number, y: number, z: number, seed: number): number {
  const h =
    Math.imul(x | 0, 0x1f123bb5) ^
    Math.imul(y | 0, 0x5f356495) ^
    Math.imul(z | 0, 0x6c8e9cf5) ^
    Math.imul(seed | 0, 0x27d4eb2d);
  return mix32(h);
}

/** Uniform value in [0, 1) for a 3D integer lattice point. */
export function hash3(x: number, y: number, z: number, seed: number): number {
  return hash3i(x, y, z, seed) / 4294967296;
}

export function hashString(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

const GRAD_COUNT_2D = 16;
const GRAD2_X = new Float32Array(GRAD_COUNT_2D);
const GRAD2_Y = new Float32Array(GRAD_COUNT_2D);
for (let i = 0; i < GRAD_COUNT_2D; i++) {
  const angle = (i / GRAD_COUNT_2D) * Math.PI * 2;
  GRAD2_X[i] = Math.cos(angle);
  GRAD2_Y[i] = Math.sin(angle);
}

const GRAD3: ReadonlyArray<readonly [number, number, number]> = [
  [1, 1, 0],
  [-1, 1, 0],
  [1, -1, 0],
  [-1, -1, 0],
  [1, 0, 1],
  [-1, 0, 1],
  [1, 0, -1],
  [-1, 0, -1],
  [0, 1, 1],
  [0, -1, 1],
  [0, 1, -1],
  [0, -1, -1],
];

function fade(t: number): number {
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function grad2(ix: number, iy: number, dx: number, dy: number, seed: number): number {
  const g = hash2i(ix, iy, seed) & 15;
  return (GRAD2_X[g] ?? 1) * dx + (GRAD2_Y[g] ?? 0) * dy;
}

/** Perlin-style gradient noise in roughly [-1, 1]. */
export function noise2D(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const xf = x - x0;
  const yf = y - y0;
  const u = fade(xf);
  const v = fade(yf);

  const n00 = grad2(x0, y0, xf, yf, seed);
  const n10 = grad2(x0 + 1, y0, xf - 1, yf, seed);
  const n01 = grad2(x0, y0 + 1, xf, yf - 1, seed);
  const n11 = grad2(x0 + 1, y0 + 1, xf - 1, yf - 1, seed);

  // Scale up slightly: 16-direction gradients peak around 0.7-0.9 in practice.
  return Math.max(-1, Math.min(1, lerp(lerp(n00, n10, u), lerp(n01, n11, u), v) * 1.35));
}

function grad3(
  ix: number,
  iy: number,
  iz: number,
  dx: number,
  dy: number,
  dz: number,
  seed: number,
): number {
  const g = GRAD3[hash3i(ix, iy, iz, seed) % GRAD3.length];
  if (!g) return 0;
  return g[0] * dx + g[1] * dy + g[2] * dz;
}

/** 3D gradient noise in roughly [-1, 1]. Used for caves and pockets. */
export function noise3D(x: number, y: number, z: number, seed: number): number {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const z0 = Math.floor(z);
  const xf = x - x0;
  const yf = y - y0;
  const zf = z - z0;
  const u = fade(xf);
  const v = fade(yf);
  const w = fade(zf);

  const n000 = grad3(x0, y0, z0, xf, yf, zf, seed);
  const n100 = grad3(x0 + 1, y0, z0, xf - 1, yf, zf, seed);
  const n010 = grad3(x0, y0 + 1, z0, xf, yf - 1, zf, seed);
  const n110 = grad3(x0 + 1, y0 + 1, z0, xf - 1, yf - 1, zf, seed);
  const n001 = grad3(x0, y0, z0 + 1, xf, yf, zf - 1, seed);
  const n101 = grad3(x0 + 1, y0, z0 + 1, xf - 1, yf, zf - 1, seed);
  const n011 = grad3(x0, y0 + 1, z0 + 1, xf, yf - 1, zf - 1, seed);
  const n111 = grad3(x0 + 1, y0 + 1, z0 + 1, xf - 1, yf - 1, zf - 1, seed);

  const x00 = lerp(n000, n100, u);
  const x10 = lerp(n010, n110, u);
  const x01 = lerp(n001, n101, u);
  const x11 = lerp(n011, n111, u);
  const xyz = lerp(lerp(x00, x10, v), lerp(x01, x11, v), w);
  return Math.max(-1, Math.min(1, xyz * 1.25));
}

export function fbm2D(
  x: number,
  z: number,
  seed: number,
  octaves: number,
  lacunarity = 2,
  gain = 0.5,
): number {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2D(x * frequency, z * frequency, seed + i * 1013) * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

/** Ridged multifractal in [0, 1]: sharp crests for mountain ranges. */
export function ridged2D(
  x: number,
  z: number,
  seed: number,
  octaves: number,
  lacunarity = 2,
  gain = 0.5,
): number {
  let amplitude = 1;
  let frequency = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = noise2D(x * frequency, z * frequency, seed + i * 1571);
    const ridge = 1 - Math.abs(n);
    sum += ridge * ridge * amplitude;
    norm += amplitude;
    amplitude *= gain;
    frequency *= lacunarity;
  }
  return norm > 0 ? sum / norm : 0;
}

export function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.max(0, Math.min(1, (value - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}
