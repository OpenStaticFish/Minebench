import {
  AmbientLight, BackSide, BoxGeometry, DirectionalLight, EdgesGeometry, Fog,
  LineBasicMaterial, LineSegments, Mesh, PerspectiveCamera, Scene, WebGLRenderer,
} from 'three'
import { Block, chunkKey, SIZE } from './blocks'
import { meshChunk } from './mesh'
import { clouds, sails } from './scenery'
import { skyMaterial, terrainMaterial } from './shaders'
import { mill } from './terrain'
import type { World } from './world'
import type { Hit } from './player'

export class Renderer {
  readonly camera = new PerspectiveCamera(64, 1, .055, 330)
  private gl: WebGLRenderer
  private scene = new Scene()
  private terrain
  private chunks = new Map<string, Mesh>()
  private queue: { x: number; z: number; distance: number }[] = []
  private center = ''
  private clouds = clouds()
  private rotor = sails()
  private selection = new LineSegments(
    new EdgesGeometry(new BoxGeometry(1.006, 1.006, 1.006)),
    new LineBasicMaterial({ color: 0xfff4be }),
  )

  constructor(canvas: HTMLCanvasElement, atlas: HTMLCanvasElement, private world: World) {
    this.gl = new WebGLRenderer({ canvas, antialias: true, alpha: false })
    this.terrain = terrainMaterial(atlas)
    const sky = new Mesh(new BoxGeometry(2, 2, 2), skyMaterial())
    sky.material.side = BackSide
    sky.frustumCulled = false
    sky.renderOrder = -1
    const sun = new DirectionalLight(0xfff2ce, 1.9)
    sun.position.set(-6, 9, 4)
    this.scene.fog = new Fog(0xc5ddff, 42, 238)
    this.scene.add(sky, this.clouds, this.rotor, this.selection, sun, new AmbientLight(0xe5efff, 2.54))
    this.resize()
  }

  resize() {
    this.gl.setPixelRatio(Math.min(devicePixelRatio, 1.75))
    this.gl.setSize(innerWidth, innerHeight, false)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }

  private drop(key: string) {
    const mesh = this.chunks.get(key)
    if (!mesh) return
    this.scene.remove(mesh)
    mesh.geometry.dispose()
    this.chunks.delete(key)
  }

  private build(x: number, z: number) {
    const mesh = new Mesh(meshChunk(this.world, x, z), this.terrain)
    this.chunks.set(chunkKey(x, z), mesh)
    this.scene.add(mesh)
  }

  private stream(radius: number) {
    const { x, z } = this.camera.position
    const cx = Math.floor(x / SIZE), cz = Math.floor(z / SIZE)
    const center = `${cx}:${cz}:${radius}`
    if (center !== this.center) {
      this.center = center
      this.terrain.uniforms.far!.value = radius * SIZE
      this.queue.length = 0
      const keep = new Set<string>()
      for (let a = -radius; a <= radius; a++) for (let b = -radius; b <= radius; b++) {
        const distance = Math.hypot(a, b)
        if (distance > radius + .75) continue
        const key = chunkKey(cx + a, cz + b)
        keep.add(key)
        if (!this.chunks.has(key)) this.queue.push({ x: cx + a, z: cz + b, distance })
      }
      this.queue.sort((a, b) => b.distance - a.distance)
      for (const key of this.chunks.keys()) if (!keep.has(key)) this.drop(key)
      this.world.retain(cx, cz, radius + 1)
    }
    for (const key of this.world.dirty) {
      if (!this.chunks.has(key)) continue
      this.drop(key)
      const [a, b] = key.split(':')
      this.build(Number(a), Number(b))
    }
    this.world.dirty.clear()
    // Give a cold start more time than ordinary walking across a boundary.
    const until = performance.now() + (this.queue.length > 40 ? 17 : 7)
    while (this.queue.length && performance.now() < until) {
      const next = this.queue.pop()!
      this.build(next.x, next.z)
    }
  }

  get ready() { return this.queue.length === 0 }

  draw(radius: number, time: number, hit: Hit | null) {
    this.stream(radius)
    const { x, y, z } = this.camera.position
    const underwater = this.world.get(Math.floor(x), Math.floor(y), Math.floor(z)) === Block.Water
    this.terrain.uniforms.underwater!.value = underwater
    this.terrain.uniforms.time!.value = time
    this.clouds.position.set(x + Math.sin(time * .017) * 21, 0, z)
    this.rotor.visible = Math.hypot(x - mill.x, z - mill.z) < radius * SIZE * .9 &&
      this.world.get(mill.x, mill.y + 9, mill.z + 3) === Block.Hub
    this.rotor.rotation.z = .96 - time * .17
    this.selection.visible = !!hit
    if (hit) this.selection.position.set(hit.x + .5, hit.y + .5, hit.z + .5)
    this.gl.render(this.scene, this.camera)
  }
}
