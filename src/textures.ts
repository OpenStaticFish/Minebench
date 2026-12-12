import { Block as B } from './blocks'
import { random } from './terrain'

const turf = 19, rings = 20
export const tileCount = 21
export function tile(block: B, normalY: number) {
  if (block === B.Grass) return normalY === 1 ? block : normalY < 0 ? B.Soil : turf
  if (block === B.Log && normalY) return rings
  return block
}

// sRGB palette. Each motif is drawn once at 16 px then given a gutter for mipmaps.
const colors = [
  '', '#98cd47', '#a46b43', '#9296a1', '#f6da91', '#855032', '#66b439',
  '#31bcdb', '#fffaff', '#307b56', '#c98747', '#ffedc8', '#de5830',
  '#345062', '#764126', '', '', '', '', '#a46b43', '#d7a265',
]

function pixel(id: number, x: number, y: number) {
  const coarse = random(x >> 1, y >> 1, id)
  const fine = random(x, y, id)
  let color = colors[id]!
  let delta = (coarse - .5) * 16 + (fine - .5) * 11
  if (id === turf) {
    const edge = Math.floor(3 + random(x >> 1, 31) * 4)
    if (y < edge) color = '#88c841'
    if (y === edge) delta -= 26
  }
  if (id === B.Soil || id === turf || id === B.Rock) {
    if (fine > .91) delta += 17
    if (fine < .09) delta -= 20
  }
  if (id === B.Grass) delta += fine > .85 ? 13 : fine < .11 ? -12 : 0
  if (id === B.Leaf || id === B.Pine)
    delta += (random(x, y >> 1, 45) - .5) * 46 + (fine > .8 ? 11 : -4)
  if (id === B.Log) delta += (random(x, 55) - .55) * 43 + (random(x, y >> 2, 9) - .5) * 17
  if (id === rings) {
    const d = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5))
    if (d > 6) color = '#794129'
    else if (d % 2 < 1) delta -= 28
  }
  if (id === B.Planks || id === B.Tiles) {
    if (y % 4 === 3 || (x + (y >> 2) * 7) % 16 === 0) delta -= 34
    else if (y % 4 === 0) delta += 17
  }
  if (id === B.Window && (x === 7 || y === 8)) color = '#c99559'
  if (id === B.Water && (y + (x >> 2)) % 7 === 0) delta += 32
  const rgb = parseInt(color.slice(1), 16)
  return `rgb(${(rgb >> 16) + delta},${((rgb >> 8) & 255) + delta},${(rgb & 255) + delta})`
}

function plant(c: CanvasRenderingContext2D, id: number) {
  for (let i = 0; i < (id === B.Tuft ? 11 : 5); i++) {
    const height = 2 + Math.floor(random(i, 5) * (id === B.Tuft ? 8 : 4))
    c.fillStyle = i % 2 ? '#76b632' : '#579930'
    for (let j = 0; j < height; j++) {
      const x = Math.floor(i * 1.25 + 2 + (i % 2 ? 1 : -1) * j * .3)
      c.fillRect(x, 15 - j, 1, 1)
    }
    c.fillStyle = '#bddf55'
    c.fillRect(Math.floor(i * 1.25 + 2 + (i % 2 ? 1 : -1) * height * .3), 15 - height, 1, 2)
  }
  if (id === B.Tuft) return
  const y = id === B.Daisy ? 6 : id === B.Poppy ? 4 : 8
  c.fillStyle = '#448431'
  c.fillRect(7, y, 2, 16 - y)
  c.fillRect(4, y + 4, 4, 2)
  c.fillRect(8, y + 3, 4, 2)
  c.fillStyle = id === B.Daisy ? '#fffce6' : id === B.Poppy ? '#ff4731' : '#ffbd17'
  c.fillRect(4, y - 1, 8, 3)
  c.fillRect(6, y - 3, 4, 7)
  c.fillStyle = id === B.Poppy ? '#ff972f' : id === B.Daisy ? '#ffc219' : '#fff276'
  c.fillRect(7, y - 1, 2, 3)
}

export function makeAtlas() {
  const atlas = document.createElement('canvas')
  atlas.width = tileCount * 32
  atlas.height = 32
  const c = atlas.getContext('2d')!
  for (let id = 1; id < tileCount; id++) {
    c.setTransform(1, 0, 0, 1, id * 32 + 8, 8)
    if (id >= B.Tuft && id <= B.Buttercup) plant(c, id)
    else for (let y = -8; y < 24; y++) for (let x = -8; x < 24; x++) {
      c.fillStyle = pixel(id, Math.max(0, Math.min(15, x)), Math.max(0, Math.min(15, y)))
      c.fillRect(x, y, 1, 1)
    }
  }
  return atlas
}
