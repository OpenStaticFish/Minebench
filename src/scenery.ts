import {
  BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshLambertMaterial,
} from 'three'
import { mill, random } from './terrain'

const cube = new BoxGeometry()
const surface = new MeshLambertMaterial()

// Batch the box details into a single draw for each moving object.
function boxes() {
  const matrices: Matrix4[] = [], colors: Color[] = []
  return {
    add(x: number, y: number, z: number, w: number, h: number, d: number, color: number) {
      matrices.push(new Matrix4().makeScale(w, h, d).setPosition(x, y, z))
      colors.push(new Color(color))
    },
    build() {
      const mesh = new InstancedMesh(cube, surface, matrices.length)
      matrices.forEach((m, i) => {
        mesh.setMatrixAt(i, m)
        mesh.setColorAt(i, colors[i]!)
      })
      return mesh
    },
  }
}

export function clouds() {
  const cluster = boxes()
  cluster.add(64, 61, -90, 29, 2, 10, 0xfff9ed)
  cluster.add(73, 64, -94, 18, 5, 12, 0xfff9ed)
  cluster.add(86, 62, -90, 14, 2, 10, 0xfff9ed)
  cluster.add(41, 60, -91, 8, 1, 5, 0xfff9ed)
  for (let i = 0; i < 59; i++) {
    const x = Math.floor(random(i, 6) * 360 - 180)
    const z = Math.floor(random(i, 1) * 360 - 180)
    const y = 60 + Math.floor(random(i, 2) * 11)
    if (Math.abs(x) < 20 && z < 0) continue
    const w = 8 + Math.floor(random(i, 20) * 27)
    cluster.add(x, y, z, w, 2, 10, 0xfff9ed)
    cluster.add(x + w*.2, y + 2, z + 2, w*.42, 4, 9, 0xfff9ed)
    cluster.add(x - w*.24, y + 1, z - 4, w*.46, 3, 7, 0xfff9ed)
    cluster.add(x + w*.78, y, z - 3, w*.25, 1, 4, 0xfff9ed)
  }
  return cluster.build()
}

export function sails() {
  const group = new Group()
  group.position.set(mill.x + .5, mill.y + 9.5, mill.z + 4.35)
  const blade = boxes()
  blade.add(0, 3.4, 0, .33, 6.8, .36, 0x663329)
  blade.add(.84, 4.45, 0, 1.36, 4.7, .22, 0xffedba)
  blade.add(1.54, 4.45, 0, .15, 4.7, .25, 0xa85932)
  for (let i = 0; i < 5; i++) blade.add(.82, 2.1 + i * 1.16, .1, 1.5, .09, .15, 0xa85932)
  for (let i = 0; i < 4; i++) {
    const mesh = blade.build()
    mesh.rotation.z = i * Math.PI / 2
    group.add(mesh)
  }
  const hub = boxes()
  hub.add(0, 0, 0, 1.14, 1.14, 1.05, 0x5e3324)
  hub.add(0, 0, .6, .69, .69, .24, 0xffb948)
  group.add(hub.build())
  return group
}
