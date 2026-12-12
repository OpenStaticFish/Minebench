import './src/style.css'
import { Vector3 } from 'three'
import { drawArt } from './src/art'
import { Block, palette, SEED } from './src/blocks'
import { download, drawHud } from './src/hud'
import { Player, trace } from './src/player'
import { Renderer } from './src/renderer'
import { makeAtlas } from './src/textures'
import { World } from './src/world'

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const canvas = byId<HTMLCanvasElement>('world')
const hud = byId<HTMLCanvasElement>('hud')
const menu = byId('menu')
const status = byId('status')
const distance = byId<HTMLInputElement>('distance')
const sensitivity = byId<HTMLInputElement>('sensitivity')
const keys = new Set<string>()
const world = new World()
const player = new Player(world)
const atlas = makeAtlas()
drawArt()
byId('seed').textContent = `Seed ${SEED}`
canvas.addEventListener('webglcontextcreationerror', () => {
  status.hidden = false
  status.textContent = 'Sunvale needs WebGL 2. Enable hardware acceleration and reload.'
  menu.hidden = true
})
const renderer = new Renderer(canvas, atlas, world)
const camera = renderer.camera
const direction = new Vector3()
let slot = 0
let capture = false
let screen: 'home' | 'pause' | 'options' | 'help' | 'playing' = 'home'
let parentMenu: 'home' | 'pause' = 'home'
let previousFocus: HTMLElement | null = null
let redraw = true

function refreshHud() {
  drawHud(hud, atlas, slot, player.flying)
}

function notice(text: string) {
  status.textContent = text
  status.hidden = false
  setTimeout(() => { if (status.textContent === text) status.hidden = true }, 2600)
}

for (const input of [distance, sensitivity]) {
  const output = document.querySelector(`output[for="${input.id}"]`)!
  const update = () => {
    output.textContent = input.value + (input === distance ? ' chunks' : '%')
    redraw = true
  }
  input.addEventListener('input', update)
  update()
}

function show(next: typeof screen) {
  keys.clear()
  redraw = true
  if (next === 'help' || next === 'options') previousFocus = document.activeElement as HTMLElement
  if (next === 'pause' || next === 'home') parentMenu = next
  screen = next
  const playing = screen === 'playing'
  menu.hidden = playing
  menu.classList.toggle('modal', next !== 'home')
  hud.hidden = !playing
  for (const section of menu.querySelectorAll('section')) section.hidden = section.id !== next
  camera.fov = parentMenu === 'home' && !playing ? 62 : 70
  camera.updateProjectionMatrix()
  if (playing) {
    refreshHud()
    // Enter on the click gesture; some embedded browsers deny pointer lock.
    if (canvas.requestPointerLock) canvas.requestPointerLock()?.catch(unlocked)
    else notice('Mouse unlocked · Esc to pause')
  } else {
    if (document.pointerLockElement) document.exitPointerLock()
    if (next !== 'home') byId(next).querySelector<HTMLElement>('input,button')?.focus()
  }
}

function back() {
  show(parentMenu)
  previousFocus?.focus()
}
document.querySelectorAll('.play').forEach(el => el.addEventListener('click', () => show('playing')))
document.querySelectorAll('.controls').forEach(el => el.addEventListener('click', () => show('help')))
document.querySelectorAll('.settings').forEach(el => el.addEventListener('click', () => show('options')))
document.querySelectorAll('.back').forEach(el => el.addEventListener('click', back))
byId('return').onclick = () => show('home')

function pause() {
  if (screen === 'playing') show('pause')
}
document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) pause()
})
function unlocked() {
  if (screen === 'playing') notice('Mouse unlocked · Esc to pause')
}
document.addEventListener('pointerlockerror', unlocked)
window.addEventListener('blur', pause)
window.addEventListener('resize', () => {
  redraw = true
  renderer.resize()
  refreshHud()
})
document.fonts.ready.then(refreshHud)
document.addEventListener('keydown', e => {
  if (e.code === 'Escape') {
    if (screen === 'options' || screen === 'help') back()
    else pause()
    return
  }
  if (screen !== 'playing' || e.ctrlKey || e.altKey || e.metaKey) return
  e.preventDefault()
  if (e.repeat) return
  keys.add(e.code)
  if (e.code === 'KeyP') capture = true
  if (e.code === 'KeyF') {
    player.toggleFlight()
    refreshHud()
  }
  if (/^Digit[1-9]$/.test(e.code)) {
    slot = Number(e.code.slice(-1)) - 1
    refreshHud()
  }
})
document.addEventListener('keyup', e => keys.delete(e.code))
document.addEventListener('mousemove', e => {
  if (screen === 'playing') player.look(e.movementX, e.movementY, sensitivity.valueAsNumber / 100)
})
canvas.addEventListener('wheel', e => {
  if (screen !== 'playing') return
  e.preventDefault()
  slot = (slot + Math.sign(e.deltaY) + palette.length) % palette.length
  refreshHud()
}, { passive: false })
canvas.addEventListener('contextmenu', e => e.preventDefault())

function target() {
  return trace(world, camera.position, camera.getWorldDirection(direction), palette[slot]![0] === Block.Water)
}
canvas.addEventListener('mousedown', e => {
  if (screen !== 'playing' || (e.button !== 0 && e.button !== 2)) return
  const hit = target()
  if (hit) player.edit(hit, e.button === 2, palette[slot]![0])
})

let previous = performance.now(), time = 0
function frame(now: number) {
  requestAnimationFrame(frame)
  const dt = Math.min(.08, (now - previous) / 1000)
  previous = now
  const playing = screen === 'playing'
  const animated = playing || screen === 'home'
  if (!animated && renderer.ready && !redraw) return
  redraw = false
  if (playing) player.update(dt, keys)
  if (playing || parentMenu === 'pause') {
    camera.position.copy(player.camera)
    camera.rotation.set(player.pitch, player.yaw, 0, 'YXZ')
  } else {
    camera.position.set(.5, 26.85, 1.42)
    camera.rotation.set(-.115, Math.min(.045, (camera.aspect - 1.62) * .36), 0, 'YXZ')
  }
  if (animated && canvas.dataset.ready) time += dt
  renderer.draw(distance.valueAsNumber, time, playing ? target() : null)
  if (capture && playing) {
    capture = false
    download(canvas, hud)
  }
  if (renderer.ready && !canvas.dataset.ready) {
    status.hidden = true
    canvas.dataset.ready = 'true'
  }
}
show('home')
requestAnimationFrame(frame)
