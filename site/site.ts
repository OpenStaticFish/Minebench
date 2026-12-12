import { drawArt } from '../src/art'

drawArt()
document.querySelector('h1')!.classList.add('painted')

const toggle = document.querySelector<HTMLButtonElement>('#toggle')!
const nav = document.querySelector('nav')!
toggle.hidden = false
toggle.onclick = () => toggle.setAttribute('aria-expanded', String(toggle.getAttribute('aria-expanded') !== 'true'))
nav.onclick = () => toggle.setAttribute('aria-expanded', 'false')
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && toggle.getAttribute('aria-expanded') === 'true') {
    toggle.setAttribute('aria-expanded', 'false')
    toggle.focus()
  }
})

const figures = Array.from(document.querySelectorAll<HTMLElement>('.frames figure'))
const available = figures.filter(figure => figure.querySelector('img'))
const views = figures.slice(0, 3).filter(figure => figure.querySelector('img'))
const landscape = document.querySelector('.landscape')!
const switcher = document.querySelector<HTMLElement>('.switcher')!
const count = switcher.querySelector('.count')!
const number = (value: number) => String(value).padStart(2, '0')
let view = 0

function photo(figure: HTMLElement) {
  const img = figure.querySelector('img')!.cloneNode() as HTMLImageElement
  img.loading = 'eager'
  return img
}

function changeView(step: number) {
  view = (view + step + views.length) % views.length
  const figure = views[view]!
  if (step || !landscape.querySelector('img')) landscape.replaceChildren(photo(figure))
  count.textContent = `${number(view + 1)} / ${number(views.length)}`
  count.setAttribute('aria-label', `View ${view + 1} of ${views.length}: ${figure.dataset.title}`)
}
if (views.length) changeView(0)
if (views.length > 1) {
  switcher.hidden = false
  switcher.querySelector('button.prev')!.addEventListener('click', () => changeView(-1))
  switcher.querySelector('button.next')!.addEventListener('click', () => changeView(1))
}

const choices = document.querySelector<HTMLElement>('.choices')!
const enlarge = document.querySelector<HTMLButtonElement>('.expand')!
const dialog = document.querySelector('dialog')!
const viewer = dialog.querySelector('.viewer')!
const title = dialog.querySelector('#photo-title')!
if (available.length <= 1) {
  dialog.querySelectorAll<HTMLButtonElement>('.prev, .next').forEach(button => { button.hidden = true })
}
let selected = 0
const buttons = figures.map((figure, index) => {
  const button = document.createElement('button')
  button.textContent = figure.dataset.title!
  button.dataset.n = number(index + 1)
  button.onclick = () => select(index)
  choices.append(button)
  return button
})

function select(index: number) {
  selected = index
  figures.forEach((figure, i) => {
    figure.hidden = i !== index
    buttons[i]!.setAttribute('aria-pressed', String(i === index))
  })
  const active = figures[index]!
  enlarge.hidden = !active.querySelector('img')
  if (dialog.open) {
    title.textContent = active.dataset.title!
    viewer.replaceChildren(photo(active))
  }
}

function stepPhoto(step: number) {
  const current = available.indexOf(figures[selected]!)
  const next = (current + step + available.length) % available.length
  select(figures.indexOf(available[next]!))
}

choices.hidden = false
select(0)
enlarge.onclick = () => {
  dialog.showModal()
  select(selected)
}
dialog.querySelector('button.prev')!.addEventListener('click', () => stepPhoto(-1))
dialog.querySelector('button.next')!.addEventListener('click', () => stepPhoto(1))
dialog.onkeydown = event => {
  if (event.key === 'ArrowLeft') stepPhoto(-1)
  if (event.key === 'ArrowRight') stepPhoto(1)
}
