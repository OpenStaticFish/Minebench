import { Block, HEIGHT, SIZE, chunkKey, index, isPlant, shadowSlope, shadowSteps, solid } from './blocks'
import { generate, type Chunk } from './terrain'

// Generated chunks are disposable; only the player's changes survive eviction.
export class World {
  private chunks = new Map<string, Chunk>()
  private edits = new Map<string, Map<number, Block>>()
  readonly dirty = new Set<string>()

  chunk(cx: number, cz: number) {
    const key = chunkKey(cx, cz)
    let data = this.chunks.get(key)
    if (!data) {
      data = generate(cx, cz)
      this.edits.get(key)?.forEach((block, i) => this.write(data!, i, block))
      this.chunks.set(key, data)
    }
    return data
  }

  get(x: number, y: number, z: number): Block {
    if (y < 0) return Block.Rock
    if (y >= HEIGHT) return Block.Air
    return this.chunk(x >> 4, z >> 4).cells[index(x, y, z)]!
  }

  private write(data: Chunk, i: number, block: Block) {
    data.cells[i] = block
    const column = i % (SIZE * SIZE)
    let y = Math.max(data.tops[column]!, Math.floor(i / (SIZE * SIZE)))
    while (y > 0 && !solid(data.cells[column + y * SIZE * SIZE]!)) y--
    data.tops[column] = y
  }

  set(x: number, y: number, z: number, block: Block) {
    if (y <= 0 || y >= HEIGHT || this.get(x, y, z) === block) return false
    const cx = x >> 4, cz = z >> 4, i = index(x, y, z)
    const key = chunkKey(cx, cz)
    this.write(this.chunk(cx, cz), i, block)
    if (!this.edits.has(key)) this.edits.set(key, new Map())
    this.edits.get(key)!.set(i, block)
    // Face culling, corner occlusion and short sunlight rays all sample the halo.
    const farX = (x + 1 + shadowSteps) >> 4
    const farZ = (z + 1 + Math.round(shadowSteps * shadowSlope)) >> 4
    for (let a = (x - 1) >> 4; a <= farX; a++)
      for (let b = (z - 1) >> 4; b <= farZ; b++)
        this.dirty.add(chunkKey(a, b))
    if (!solid(block) && isPlant(this.get(x, y + 1, z))) this.set(x, y + 1, z, Block.Air)
    return true
  }

  retain(cx: number, cz: number, radius: number) {
    for (const key of this.chunks.keys()) {
      const [x, z] = key.split(':')
      if (Math.abs(Number(x) - cx) > radius || Math.abs(Number(z) - cz) > radius)
        this.chunks.delete(key)
    }
  }
}
