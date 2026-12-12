import { Block, palette } from './blocks'
import { tile } from './textures'

function cube(c: CanvasRenderingContext2D, atlas: HTMLCanvasElement, block: Block, x: number, y: number, size: number) {
  function side(a: number, b: number, d: number, e: number, dy: number, shade: number, top = false) {
    c.save()
    c.translate(x, y + size * dy)
    c.scale(size / 2, size / 2)
    c.transform(a, b, d, e, 0, 0)
    c.drawImage(atlas, tile(block, +top) * 32 + 8, 8, 16, 16, 0, 0, 1.01, 1.01)
    c.fillStyle = `rgba(25,15,40,${shade})`
    c.fillRect(0, 0, 1, 1)
    c.restore()
  }
  side(-1, -.48, 0, 1.04, 0, .12)
  side(1, -.48, 0, 1.04, 0, .35)
  side(1, .48, -1, .48, -.48, 0, true)
}

export function drawHud(canvas: HTMLCanvasElement, atlas: HTMLCanvasElement, slot: number, flying: boolean) {
  const c = canvas.getContext('2d')!
  const scale = Math.min(devicePixelRatio, 2)
  canvas.width = innerWidth * scale
  canvas.height = innerHeight * scale
  c.scale(scale, scale)
  c.imageSmoothingEnabled = false
  c.textAlign = 'center'
  c.textBaseline = 'middle'
  const mid = Math.round(innerWidth / 2), cy = Math.round(innerHeight / 2)
  function panel(x: number, y: number, w: number, h: number, fill: string, edge: string, line = 2) {
    c.beginPath()
    c.roundRect(x, y, w, h, 5)
    c.fillStyle = fill
    c.fill()
    c.lineWidth = line
    c.strokeStyle = edge
    c.stroke()
  }
  for (const i of [1, 0]) {
    c.fillStyle = i ? '#10223caa' : '#fff'
    c.fillRect(mid - 1 - i, cy - 9 - i, 2 + i*2, 18 + i*2)
    c.fillRect(mid - 9 - i, cy - 1 - i, 18 + i*2, 2 + i*2)
  }
  panel(20, 20, 142, 40, '#112034ca', '#162334')
  panel(29, 28, 25, 24, '#36475d', '#a5b3bf', 1)
  c.fillStyle = '#fff'
  c.font = '600 15px "IBM Plex Mono"'
  c.fillText('F', 41, 40)
  c.font = '700 20px "Pixelify Sans"'
  c.fillStyle = flying ? '#ffdb67' : '#fff'
  c.fillText(flying ? 'Flying' : 'Walking', 106, 40)
  const size = Math.floor(Math.min(74, (innerWidth - 18) / 9, Math.max(47, innerHeight * .076)))
  const top = innerHeight - size - Math.round(innerHeight * .038)
  panel(mid - size*4.5 - 4, top - 4, size*9 + 8, size + 8, '#0c162ad4', '#0e1828')
  for (const [i, [block]] of palette.entries()) {
    const x = mid + (i - 4) * size
    const active = slot === i
    panel(x - size/2 + 2, top + 2, size - 4, size - 4, active ? '#996e35c4' : '#25384bcc',
      active ? '#ffdc61' : '#627385', active ? 4 : 1)
    cube(c, atlas, block, x, top + size*.55, size * (active ? .64 : .56))
    c.fillStyle = active ? '#fff3ae' : '#e7eaf3'
    c.font = `600 ${Math.max(10, size * .21)}px "IBM Plex Mono"`
    c.fillText(String(i+1), x - size*.32, top + size*.2)
  }
  c.font = '700 21px "Pixelify Sans"'
  c.lineWidth = 4
  c.strokeStyle = '#162131c9'
  c.fillStyle = '#fff'
  c.strokeText(palette[slot]![1], mid, top - 26)
  c.fillText(palette[slot]![1], mid, top - 26)
}

export function download(world: HTMLCanvasElement, hud: HTMLCanvasElement) {
  const image = document.createElement('canvas')
  image.width = world.width
  image.height = world.height
  const c = image.getContext('2d')!
  c.drawImage(world, 0, 0)
  c.drawImage(hud, 0, 0, image.width, image.height)
  image.toBlob(blob => {
    if (!blob) return
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'in-game.png'
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 1000)
  })
}
