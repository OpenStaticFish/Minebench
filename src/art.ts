// Small hand-pixeled silhouettes, independent of the system icon font.
const icons: Record<string, string> = {
  play: 'M3 1h3v1h2v1h2v2h2v1h2v4h-2v1h-2v2H8v1H6v1H3z',
  controls: 'M3 3h10v1h1v2h1v3h1v5h-4v-1h-1v-2H5v2H4v1H0V9h1V6h1V4h1z M4 5v2H2v1h2v2h1V8h2V7H5V5z M11 6v2h2V6z M9 8v2h2V8z',
  settings: 'M6 0h4v2h2V1h1v1h1v1h1v1h-1v2h2v4h-2v2h1v1h-1v1h-1v1h-1v-1h-2v2H6v-2H4v1H3v-1H2v-1H1v-1h1v-2H0V6h2V4H1V3h1V2h1V1h1v1h2z M6 5v1H5v4h1v1h4v-1h1V6h-1V5z',
  back: 'M6 1h2v3H6v2h9v4H6v2h2v3H6v-2H4v-2H2V9H0V7h2V5h2V3h2z',
  home: 'M7 1h2v2h2v2h2v2h2v3h-2v5H9v-5H7v5H3v-5H1V7h2V5h2V3h2z',
  leaf: 'M7 16V9H3V8H1V6H0V3h5v1h2v2h1V4h2V2h2V1h4v5h-1v2h-2v1H9v7z',
}

const glyphs = [
  ['0111110','1111111','1100011','1100000','1111110','0111111','0000011','1100011','1111111','0111110'],
  ['1100011','1100011','1100011','1100011','1100011','1100011','1100011','1100011','1111111','0111110'],
  ['1100011','1110011','1110011','1111011','1111011','1101111','1101111','1100111','1100111','1100011'],
  ['1100011','1100011','1100011','1100011','1100011','1100011','0110110','0110110','0011100','0011100'],
  ['0011100','0111110','1110111','1100011','1100011','1111111','1111111','1100011','1100011','1100011'],
  ['110000','110000','110000','110000','110000','110000','110000','110000','111111','111111'],
  ['111111','111111','110000','110000','111110','111110','110000','110000','111111','111111'],
]

export function drawArt() {
  document.querySelectorAll<HTMLElement>('[data-icon]').forEach(el => {
    el.innerHTML = `<svg aria-hidden="true" viewBox="0 0 16 16" fill="currentColor" fill-rule="evenodd">
      <path d="${icons[el.dataset.icon!]}"/></svg>`
  })
  const canvas = document.querySelector<HTMLCanvasElement>('#logo')!
  canvas.width = 178
  canvas.height = 58
  const c = canvas.getContext('2d')!
  function box(x: number, y: number, w: number, h: number, color: string) {
    c.fillStyle = color
    c.fillRect(x, y, w, h)
  }
  const ink = '#321e21'
  const pixels: [number, number][] = []
  let left = 10
  glyphs.forEach(rows => {
    rows.forEach((row, y) => [...row].forEach((v, x) => {
      if (v === '1') pixels.push([left + x * 3, 14 + y * 3])
    }))
    left += rows[0]!.length * 3 + 4
  })
  for (const [x, y] of pixels) box(x-3, y-3, 9, 17, '#10203655')
  for (const [x, y] of pixels) box(x-3, y-3, 9, 14, ink)
  for (const [x, y] of pixels) box(x-1, y, 5, 8, '#89401f')
  for (const [x, y] of pixels) box(x-1, y-1, 5, 8, '#d2681d')
  for (const [x, y] of pixels) box(x-1, y-1, 5, 5, '#ffdc65')
  for (const [x, y] of pixels) box(x, y, 3, 3, ['#fff8b4','#fff4a0','#ffed86','#ffe372','#ffda5a',
    '#ffcd44','#ffbf35','#ffb52b','#ffaa23','#ff9f20'][(y-14)/3]!)
  for (const [x, y] of pixels) {
    if (!pixels.some(([a, b]) => x === a && b === y - 3)) box(x, y-1, 3, 2, '#ffffdd')
    if (!pixels.some(([a, b]) => x === a && b === y + 3)) box(x, y+3, 3, 1, '#f58b1a')
  }
  const leaves = [
    '              ######','           ###ooooo#','          #oooollll#',
    ' ####### #oolllllgg#',' #oooooo##lllllggg#',' #oollll##llllgggg#',
    ' #ollllll#llggggg#','  #llgggllggggg##','   #ggggglgg###',
    '    #####lg#','         #g#','         #g#','         ###',
  ]
  leaves.forEach((row, y) => [...row].forEach((p, x) => {
    if (p !== ' ') box(135 + x, y + 1, 1, 1, ({'#': ink, o:'#d3f767', l:'#83d634', g:'#388234'} as Record<string,string>)[p]!)
  }))
  for (const [x, y, r] of [[5,13,3],[32,6,2],[167,42,4],[173,33,2],[66,52,2]] as const) {
    box(x-1, y-r, 2, r*2+1, '#ffe562')
    box(x-r, y-1, r*2+1, 2, '#ffe562')
    box(x-1, y-1, 2, 2, '#ffffdd')
  }
}
