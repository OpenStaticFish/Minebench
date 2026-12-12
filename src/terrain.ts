import { Block as B, HEIGHT, index, SEA, SEED, SIZE, solid } from './blocks'

export function random(x: number, z: number, salt = 0) {
  let n = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(SEED + salt, 1274126177)
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (t: number) => t * t * (3 - 2 * t)
const clamp = (n: number) => Math.max(0, Math.min(1, n))

export function noise(x: number, z: number, scale: number, salt: number) {
  const a = Math.floor(x /= scale), b = Math.floor(z /= scale)
  const t = smooth(x - a)
  return mix(
    mix(random(a, b, salt), random(a + 1, b, salt), t),
    mix(random(a, b + 1, salt), random(a + 1, b + 1, salt), t),
    smooth(z - b),
  )
}

// A river through rolling country. Shape the first bend and distant cirque
// explicitly so the seed always opens onto an interesting, walkable vista.
export const mill = { x: 17, y: 19, z: -34 }
const hill = (x: number, z: number, width: number, depth: number) =>
  Math.exp(-((x / width) ** 2 + (z / depth) ** 2))

export function altitude(x: number, z: number) {
  const broad = noise(x, z, 34, 3)
  const rough = (noise(x, z, 8, 12) - .5) * 3 + noise(x, z, 3, 18) - .5
  const bend = x - 10 * Math.sin((z + 14) * .087) - 5 * Math.sin((z + 10) * .18)
  const water = Math.min(Math.abs(bend) - 5, Math.hypot(x, (z + 24) * .76) - 13,
    Math.hypot(x + 8, z + 37) - 11)
  const valley = smooth(clamp((water + 7) / 25))
  const plateau = hill(x, z - 4, 26, 10)
  const peaks = Math.max(
    hill(x - 23, z + 86, 18, 19), hill(x - 42, z + 81, 14, 17) * .79,
    hill(x + 24, z + 82, 24, 20) * .84, hill(x + 46, z + 74, 18, 17) * .65,
    hill(x - 77, z + 48, 23, 21) * .65,
    clamp((noise(x, z, 64, 41) - .44) * 2.4) * clamp((Math.hypot(x, z) - 50) / 40),
  )
  const crags = 19 + 14 * noise(x, z, 13, 5) + 8 * noise(x, z, 5, 43)
  let h = 8 + valley * (9 + broad * 10) + rough * (.7 + valley * .6) + peaks * crags
  h = mix(h, 24 + rough * .65, smooth(clamp(plateau * 1.35)))
  const orchard = Math.hypot(x - mill.x, z - mill.z)
  h = mix(h, mill.y, smooth(clamp((18 - orchard) / 13)))
  return Math.min(HEIGHT - 8, Math.floor(h))
}

export type Chunk = { cells: Uint8Array; tops: Uint8Array }

function tunnelAt(x: number, z: number) {
  const roof = (1 - Math.abs(noise(x, z, 14, 51) - .5) * 11) * 3.4
  const axis = 6 + noise(x, z, 26, 38) * 14
  return { roof, axis }
}

function windmill(x: number, y: number, z: number) {
  const r = Math.max(Math.abs(x), Math.abs(z))
  if (y === 9 && x === 0 && z === 3) return B.Hub
  if (y >= 11) {
    const width = 14 - y
    return r <= width && Math.abs(x) + Math.abs(z) <= width * 2 - (width > 1 ? 1 : 0)
      ? B.Tiles : B.Air
  }
  if (r > (y <= 4 ? 3 : 2)) return B.Air
  if (y === 0 || y === 4 || y === 10) return B.Planks
  if (y === 5 || (Math.abs(x) === r && Math.abs(z) === r && r >= 2)) return B.Log
  if (!x && z === 3 && y <= 2) return B.Log
  if ((x === 0 || z === 0) && (y === 7 || y === 8 || y === 3)) return B.Window
  return B.Plaster
}

export function generate(cx: number, cz: number): Chunk {
  const cells = new Uint8Array(SIZE * SIZE * HEIGHT)
  const tops = new Uint8Array(SIZE * SIZE)
  const x0 = cx * SIZE, z0 = cz * SIZE
  const inside = (x: number, z: number) => x >= x0 && x < x0 + SIZE && z >= z0 && z < z0 + SIZE

  for (let z = z0; z < z0 + SIZE; z++) for (let x = x0; x < x0 + SIZE; x++) {
    const h = altitude(x, z)
    const beach = h <= SEA + 1
    const snow = h > 36 + 6 * noise(x, z, 6, 18)
    const stone = h > 29 + 7 * noise(x, z, 10, 14)
    const surface = snow ? B.Snow : stone ? B.Rock : beach ? B.Sand : B.Grass
    // Undulating tunnels break through steeper slopes but stay below the meadow at spawn.
    const { roof, axis } = tunnelAt(x, z)
    for (let y = 0; y <= h; y++) {
      if (y > 2 && Math.abs(y - axis) < roof && (y < SEA - 3 || (h > SEA + 2 && x*x + z*z > 625))) continue
      cells[index(x, y, z)] = y === h ? surface : y < h - 3 || stone ? B.Rock : beach ? B.Sand : B.Soil
    }
    for (let y = h + 1; y <= SEA; y++) cells[index(x, y, z)] = B.Water
    const dx = x - mill.x, dz = z - mill.z
    if (Math.max(Math.abs(dx), Math.abs(dz)) <= 3) {
      for (let y = 0; y <= 14; y++) cells[index(x, mill.y + y, z)] = windmill(dx, y, dz)
    } else if (surface === B.Grass && cells[index(x, h, z)]) {
      const meadow = Math.abs(x) < 6 && z > -4 && z < 4
      const plant = random(x, z, 73) * (meadow ? .54 : 1)
      const flower = meadow ? random(x, z, 30) : noise(x, z, 4, 6)
      if (plant < .29) cells[index(x, h + 1, z)] = plant > .065 ? B.Tuft :
        flower < .38 ? B.Buttercup : flower < .6 ? B.Daisy : B.Poppy
    }
    tops[index(x, 0, z)] = Math.max(h, SEA)
  }

  // Include out-of-chunk roots so either side of a seam can be built independently.
  for (let z = z0 - 3; z < z0 + SIZE + 3; z++) for (let x = x0 - 3; x < x0 + SIZE + 3; x++) {
    const anchor = (x === -8 && z === -3) || (x === 12 && z === -5)
    if (!anchor && (random(x, z, 27) > .033 || (Math.abs(x) < 13 && z > -14 && z < 9) ||
        Math.hypot(x - mill.x, z - mill.z) < 10)) continue
    const h = altitude(x, z)
    if (h < 14 || h > 32) continue
    const { roof, axis } = tunnelAt(x, z)
    if (Math.abs(h - axis) < roof && h > SEA + 2 && x*x + z*z > 625) continue
    const pine = h > 23 && !anchor || random(x, z, 32) < .24
    const height = (pine ? 7 : 5) + Math.floor(random(x, z, 8) * 3) + (anchor ? 2 : 0)
    for (let y = 1; y <= height + 2; y++) {
      const t = y - height
      const radius = pine ? [2, 1, 2, 1, 1, 0, 0][t + 4] : [2, 3, 3, 2, 1][t + 2]
      const r = radius ?? 0
      for (let a = -r; a <= r; a++) for (let b = -r; b <= r; b++) {
        if (!inside(x + a, z + b)) continue
        const i = index(x + a, h + y, z + b)
        if (!a && !b && t < 0) cells[i] = B.Log
        else if (!solid(cells[i]!) && a*a + b*b <= r*r + random(x + a, z + b, y) * (r + 1))
          cells[i] = pine ? B.Pine : B.Leaf
      }
    }
  }
  for (let i = 0; i < tops.length; i++) {
    let y = tops[i]! + 15
    while (y > 0 && !solid(cells[i + y * SIZE * SIZE] ?? B.Air)) y--
    tops[i] = y
  }
  return { cells, tops }
}
