import { chromium } from 'playwright'
import { createServer } from 'vite'

const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
await server.listen()
try {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || Bun.which('google-chrome') || Bun.which('chromium') || undefined,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    const errors: string[] = []
    page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()) })
    page.on('pageerror', err => errors.push(err.message))
    async function capture(name: string) {
      await page.waitForSelector('#status', { state: 'hidden' })
      await page.evaluate(() => new Promise<void>(resolve =>
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
      if (errors.length) throw new Error(errors.join('\n'))
      await page.screenshot({ path: `screenshots/${name}.png` })
    }
    await page.goto(new URL('play/', server.resolvedUrls!.local[0]!).href)
    await page.waitForSelector('#world[data-ready]', { timeout: 60000 })
    await page.evaluate(() => document.fonts.ready)
    await capture('main-menu')
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await page.waitForSelector('#hud:visible')
    await capture('in-game')
  } finally {
    await browser.close()
  }
} finally {
  await server.close()
}
