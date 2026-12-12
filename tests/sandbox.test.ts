import { expect, test } from 'bun:test'
import { Vector3 } from 'three'
import { Block as B } from '../src/blocks'
import { meshChunk } from '../src/mesh'
import { Player, trace } from '../src/player'
import { World } from '../src/world'

test('edits survive eviction and cull the shared face across x = 0', () => {
  const world = new World()
  world.set(-1, 65, 5, B.Planks)
  const count = () => meshChunk(world, -1, 0).getIndex()!.count
  const before = count()
  world.dirty.clear()
  world.set(0, 65, 5, B.Sand)
  expect(world.dirty.has('-1:0')).toBe(true)
  expect(count()).toBe(before - 6)
  world.set(0, 65, 5, B.Air)
  world.set(2, 24, 1, B.Air)
  world.retain(20, 10, 2)
  expect(world.get(-1, 65, 5)).toBe(B.Planks)
  expect(world.get(2, 24, 1)).toBe(B.Air)
  expect(count()).toBe(before)
})

test('ray traverses negative coordinates, respects reach and places against the entry face', () => {
  const world = new World()
  const player = new Player(world)
  const origin = new Vector3(.5, 65.5, 0)
  const left = new Vector3(-1, 0, 0)
  world.set(-8, 65, 0, B.Rock)
  expect(trace(world, origin, left, false)).toBeNull()
  world.set(-3, 65, 0, B.Rock)
  const hit = trace(world, origin, left, false)!
  expect(hit.adjacent).toEqual({ x: -2, y: 65, z: 0 })
  expect(player.edit(hit, true, B.Log)).toBe(true)
  expect(world.get(-2, 65, 0)).toBe(B.Log)
  expect(player.edit(hit, false, B.Log)).toBe(true)
  expect(world.get(-3, 65, 0)).toBe(B.Air)
})

test('spawn supports jumping and landing but not self-placement or digging through the floor', () => {
  const world = new World()
  const player = new Player(world)
  const floor = trace(world, player.camera, new Vector3(0, -1, 0), false)!
  expect(floor.y).toBe(24)
  expect(player.edit(floor, true, B.Rock)).toBe(false)
  const start = player.feet.y
  player.update(1/60, new Set(['Space']))
  for (let i = 0; i < 19; i++) player.update(1/60, new Set())
  expect(player.feet.y).toBeGreaterThan(start + 1)
  for (let i = 0; i < 25; i++) player.update(1/60, new Set())
  expect(player.feet.y).toBe(start)
  expect(world.set(0, 0, 0, B.Air)).toBe(false)
})

test('flight hovers, respects walls, and falls back to the terrain on toggle', () => {
  const world = new World()
  const player = new Player(world)
  player.yaw = 0
  player.toggleFlight()
  for (let i = 0; i < 30; i++) player.update(1/60, new Set(['Space']))
  expect(player.feet.y).toBeCloseTo(29)
  world.set(1, 30, -2, B.Rock)
  for (let i = 0; i < 10; i++) player.update(.08, new Set(['KeyW']))
  expect(player.feet.z).toBeCloseTo(-.69)
  expect(player.feet.y).toBeCloseTo(29)
  player.toggleFlight()
  for (let i = 0; i < 20; i++) player.update(.08, new Set())
  expect(player.feet.y).toBeCloseTo(25)
})
