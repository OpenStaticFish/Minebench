import { chromium } from 'playwright'
import { preview } from 'vite'
import { strict as assert } from 'node:assert'

const site = await preview({ preview: { host: '127.0.0.1', port: 0 } })
try {
  const browser = await chromium.launch({
    executablePath: process.env.CHROME_PATH || Bun.which('google-chrome') || Bun.which('chromium') || undefined,
    args: ['--enable-unsafe-swiftshader'],
  })
  try {
    for (const [width, height] of [[1440, 900], [390, 844]] as const) {
      const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' })
      const errors: string[] = []
      page.on('pageerror', error => errors.push(error.message))
      page.on('response', response => { if (response.status() >= 400) errors.push(response.url()) })
      await page.goto(site.resolvedUrls!.local[0]!)
      await page.evaluate(async () => {
        document.querySelectorAll('img').forEach(img => { img.loading = 'eager' })
        await document.fonts.ready
        await Promise.all(Array.from(document.images, img => img.decode()))
      })
      assert(await page.evaluate(() => document.documentElement.scrollWidth === innerWidth), `Overflow at ${width}px`)
      await page.screenshot({ path: `site-review/${width}.png`, fullPage: true })
      const next = page.getByRole('button', { name: 'Next view' })
      if (await next.isVisible()) {
        const before = await page.locator('.landscape img').getAttribute('src')
        await next.click()
        assert.notEqual(await page.locator('.landscape img').getAttribute('src'), before)
      }
      if (width < 860) await page.locator('#toggle').click()
      await page.getByRole('navigation').getByText('Screenshots').click()
      await page.getByRole('button', { name: 'Main menu' }).click()
      const zoom = page.locator('.expand')
      if (await zoom.isVisible()) {
        await zoom.focus()
        await page.keyboard.press('Enter')
        await page.waitForSelector('dialog[open]')
        await page.keyboard.press('ArrowRight')
        await page.keyboard.press('Escape')
        await page.waitForSelector('dialog', { state: 'hidden' })
      }
      await page.locator('header a[href="/play/"]').click()
      await page.waitForSelector('#world[data-ready]', { timeout: 60000 })
      assert.deepEqual(errors, [])
      console.log(`${width}px: reviewed homepage and opened game`)
      await page.close()
    }
  } finally {
    await browser.close()
  }
} finally {
  await site.close()
}
