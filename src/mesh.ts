import { BufferGeometry, Float32BufferAttribute } from 'three'
import { Block as B, HEIGHT, SIZE, index, isPlant, shadowSlope, shadowSteps, solid } from './blocks'
import { random } from './terrain'
import { tile, tileCount } from './textures'
import type { World } from './world'

// A one-cell apron makes neighbor and corner lookups linear, even on chunk seams.
const W = SIZE + 2, L = W * W
type Axis = readonly [number, number, number]
const offset = ([x, y, z]: Axis) => x + y * L + z * W
function face(n: Axis, u: Axis, v: Axis, light: number) {
  return { n, u, v, light, dn: offset(n), du: offset(u), dv: offset(v) }
}
const faces = [
  face([0, 1, 0], [1, 0, 0], [0, 0, -1], 1),
  face([0, -1, 0], [1, 0, 0], [0, 0, 1], .52),
  face([0, 0, 1], [1, 0, 0], [0, 1, 0], .78),
  face([0, 0, -1], [-1, 0, 0], [0, 1, 0], .91),
  face([1, 0, 0], [0, 0, -1], [0, 1, 0], .66),
  face([-1, 0, 0], [0, 0, 1], [0, 1, 0], .94),
]
const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const

export function meshChunk(world: World, cx: number, cz: number) {
  const cells = new Uint8Array(L * (HEIGHT + 2))
  const shadow = new Float32Array(L)
  const x0 = cx * SIZE, z0 = cz * SIZE
  const neighbors = Array.from({ length: 9 }, (_, i) => world.chunk(cx + i % 3 - 1, cz + Math.floor(i / 3) - 1))
  const at = (x: number, z: number) => neighbors[4 + (x >> 4) + (z >> 4) * 3]!
  for (let z = -1; z <= SIZE; z++) for (let x = -1; x <= SIZE; x++) {
    const column = x + 1 + W * (z + 1)
    const data = at(x, z)
    cells[column] = B.Rock
    for (let y = 0; y < HEIGHT; y++) cells[column + (y + 1) * L] = data.cells[index(x, y, z)]!
    // Horizon height along a short diagonal sun ray, in voxel units.
    let horizon = data.tops[index(x, 0, z)]!
    for (let i = 1; i <= shadowSteps; i++) {
      const a = x - i, b = z - Math.round(i * shadowSlope)
      horizon = Math.max(horizon, at(a, b).tops[index(a, 0, b)]! - i * .86)
    }
    shadow[column] = horizon
  }

  const position: number[] = [], uv: number[] = [], tint: number[] = [], indices: number[] = []
  function quad(flip = false) {
    const a = position.length / 3 - 4
    if (flip) indices.push(a, a + 1, a + 3, a + 1, a + 2, a + 3)
    else indices.push(a, a + 1, a + 2, a, a + 2, a + 3)
  }
  function tex(id: number, s: number, t: number) {
    uv.push((id + .5 + s * .25) / tileCount, .5 + t * .25)
  }

  for (let y = 0; y < HEIGHT; y++) for (let z = 0; z < SIZE; z++) for (let x = 0; x < SIZE; x++) {
    const col = x + 1 + W * (z + 1), i = col + L * (y + 1)
    const block = cells[i]!
    if (!block) continue
    const X = x0 + x, Z = z0 + z
    if (isPlant(block)) {
      const shade = shadow[col]! > y ? .74 : 1
      const size = .33 + random(X, Z, 60) * .1
      for (const dir of [-1, 1]) for (const side of [-1, 1]) {
        for (const [s, t] of corners) {
          position.push(X + .5 + side * s * size, y + (1 + t) * size, Z + .5 + dir * side * s * size)
          tex(block, s, t)
          tint.push(shade + t * .16 - .09, shade + t * .16 - .09, .94, 0)
        }
        quad()
      }
      continue
    }
    const water = block === B.Water
    for (const { n, u, v, light, dn, du, dv } of faces) {
      const j = i + dn, other = cells[j]!
      if (solid(other) || (water && other === B.Water)) continue
      const id = tile(block, n[1])
      const leaf = block === B.Leaf || block === B.Pine
      const variation = random(X, Z, y)
      const brightness = light * (1 + (variation - .5) * (leaf ? .2 : .08))
      const horizon = shadow[col + n[0] + n[2] * W]!
      const shade = Math.min(1, Math.max(0, (horizon - y - n[1] + .65) * .7))
      let depth = 0
      if (water) {
        depth = 1
        while (depth < 6 && cells[i - depth * L] === B.Water) depth++
      }
      let diagonal = 0
      for (const [s, t] of corners) {
        const a = j + du * s, b = j + dv * t
        const occupied = +solid(cells[a]!) + +solid(cells[b]!)
        const occlusion = occupied === 2 ? 3 : occupied + +solid(cells[a + dv * t]!)
        diagonal += occlusion * s * t
        const ao = brightness * (1 - occlusion * (leaf ? .074 : .115))
        tint.push(ao * (1 - shade * .38), ao * (1 - shade * .25),
          ao * (1 - shade * .04) + (1 - ao) * .24, depth)
        tex(id, s, t)
        const py = y + .5 + (n[1] + s * u[1] + t * v[1]) * .5
        position.push(
          X + .5 + (n[0] + s * u[0] + t * v[0]) * .5,
          water && py > y && cells[i + L] !== B.Water ? py - .13 : py,
          Z + .5 + (n[2] + s * u[2] + t * v[2]) * .5,
        )
      }
      quad(diagonal < 0)
    }
  }
  const geo = new BufferGeometry()
  geo.setAttribute('position', new Float32BufferAttribute(position, 3))
  geo.setAttribute('uv', new Float32BufferAttribute(uv, 2))
  geo.setAttribute('tint', new Float32BufferAttribute(tint, 4))
  geo.setIndex(indices)
  geo.computeBoundingSphere()
  return geo
}
