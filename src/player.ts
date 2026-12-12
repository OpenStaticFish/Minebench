import { Vector3 } from 'three'
import { Block, HEIGHT, isPlant, solid } from './blocks'
import type { World } from './world'

type Cell = { x: number; y: number; z: number }
export type Hit = Cell & { adjacent: Cell }
const axes = ['x', 'y', 'z'] as const
const radius = .31, height = 1.8, eye = 1.62, epsilon = .00001

// Grid DDA visits each intersected cell once, retaining the entering face.
export function trace(world: World, origin: Vector3, direction: Vector3, water: boolean): Hit | null {
  const cell = origin.clone().floor()
  const step = direction.clone()
  const delta = new Vector3(), next = new Vector3()
  for (const k of axes) {
    step[k] = Math.sign(direction[k])
    delta[k] = Math.abs(1 / direction[k])
    const edge = cell[k] + (step[k] > 0 ? 1 : 0)
    next[k] = step[k] ? (edge - origin[k]) / direction[k] : Infinity
  }
  while (true) {
    const axis = next.x < next.y ? (next.x < next.z ? 'x' : 'z') : (next.y < next.z ? 'y' : 'z')
    if (next[axis] > 7) return null
    next[axis] += delta[axis]
    cell[axis] += step[axis]
    const { x, y, z } = cell
    const b = world.get(x, y, z)
    if (solid(b) || (water && b === Block.Water) || (isPlant(b) && b !== Block.Tuft)) {
      const adjacent = { x, y, z }
      adjacent[axis] -= step[axis]
      return { x, y, z, adjacent }
    }
  }
}

export class Player {
  readonly feet = new Vector3(1.5, 25, .5)
  private velocity = new Vector3()
  private grounded = true
  flying = false
  yaw = -.065
  pitch = -.185

  constructor(private world: World) {}

  get camera() { return this.feet.clone().setY(this.feet.y + eye) }

  look(dx: number, dy: number, sensitivity: number) {
    this.yaw -= dx * .002 * sensitivity
    this.pitch = Math.max(-1.55, Math.min(1.55, this.pitch - dy * .002 * sensitivity))
  }

  toggleFlight() {
    this.flying = !this.flying
    this.velocity.y = 0
    this.grounded = false
  }

  edit(hit: Hit, placing: boolean, block: Block) {
    if (!placing) return this.world.set(hit.x, hit.y, hit.z, Block.Air)
    const { x, y, z } = hit.adjacent, p = this.feet
    if (p.x + radius > x && p.x - radius < x + 1 && p.z + radius > z &&
        p.z - radius < z + 1 && p.y + height > y && p.y < y + 1) return false
    if (solid(this.world.get(x, y, z))) return false
    return this.world.set(x, y, z, block)
  }

  private move(axis: keyof Cell, amount: number) {
    if (!amount) return
    const p = this.feet
    p[axis] += amount
    for (let x = Math.floor(p.x - radius + epsilon); x < p.x + radius - epsilon; x++)
      for (let z = Math.floor(p.z - radius + epsilon); z < p.z + radius - epsilon; z++)
        for (let y = Math.floor(p.y + epsilon); y < p.y + height - epsilon; y++) {
          if (!solid(this.world.get(x, y, z))) continue
          const edge = { x, y, z }[axis]
          if (axis === 'y') {
            this.grounded = amount < 0
            p.y = amount < 0 ? edge + 1 : edge - height
          } else p[axis] = amount < 0 ? edge + 1 + radius : edge - radius
          this.velocity[axis] = 0
          return
        }
  }

  update(dt: number, keys: Set<string>) {
    const down = (key: string) => Number(keys.has(key))
    const side = down('KeyD') - down('KeyA'), forward = down('KeyW') - down('KeyS')
    const { x, y, z } = this.feet
    const swimming = this.world.get(Math.floor(x), Math.floor(y + .5), Math.floor(z)) === Block.Water
    const speed = (this.flying ? 10 : swimming ? 3.8 : 5.7) / Math.max(1, Math.hypot(side, forward))
    const vx = (side * Math.cos(this.yaw) - forward * Math.sin(this.yaw)) * speed
    const vz = (-forward * Math.cos(this.yaw) - side * Math.sin(this.yaw)) * speed
    const v = this.velocity
    const ease = 1 - Math.exp(-dt * 21)
    v.x += (vx - v.x) * ease
    v.z += (vz - v.z) * ease
    if (this.flying) v.y = 8 * (down('Space') - Math.max(down('ShiftLeft'), down('ShiftRight')))
    else if (swimming) v.y = down('Space') ? 5.8 : -2.8
    else {
      if (this.grounded && down('Space')) v.y = 8.7
      v.y = Math.max(-32, v.y - 26 * dt)
    }
    this.grounded = false
    // Keep each sweep shorter than a voxel even after a long frame.
    const steps = Math.max(1, Math.ceil(dt * 32 / .4))
    for (let i = 0; i < steps; i++) {
      this.move('x', v.x * dt / steps)
      this.move('z', v.z * dt / steps)
      this.move('y', v.y * dt / steps)
    }
    this.feet.y = Math.min(HEIGHT + 25, this.feet.y)
  }
}
