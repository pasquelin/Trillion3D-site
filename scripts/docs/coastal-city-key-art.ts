import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { launchChrome } from '../chrome.ts'
import { ROOT } from '../engine.ts'
import { drawnShare, RENDER_ONLY, unopenedMessage } from './examples/capture.ts'

/**
 * Draws the coastal city's key art — the still its loading screen shows (`kit/loadingCover.ts`) —
 * with this engine, from the cooked city: the page's first view, the frame its menu's flight
 * starts on, once the page says the world's first image was shown (`data-first-view`) and the view
 * was given time to converge, at 1920×1080, written as WebP
 * to `site/assets/examples/coastal-city/key-art.webp`.
 *
 * It reads the page from a site already built and served — the address given as its argument,
 * `http://127.0.0.1:4251` by default —, as it is: the engine's own quality and resolution, as
 * every reader gets them. The page opens for a capture (`?capture`): no menu, the loading screen
 * drawn nowhere but saying its line on the document, the first view held. A still mostly black is refused.
 */
const BASE = process.argv[2] ?? 'http://127.0.0.1:4251',
  PAGE = 'examples/a-coastal-city.html',
  ART = resolve(ROOT, 'site/assets/examples/coastal-city/key-art.webp')
/** The size of the still, and the WebP quality it is encoded at. */
const SIZE = { width: 1920, height: 1080 },
  WEBP_QUALITY = 0.9
/** How long a cold headless Chrome, the city's load and its first view may take, ms. */
const SETTLE_WAIT_MS = 300_000
/** How long, ms, the read of a stalled page's loading line waits before the failure is told without it. */
const LINE_READ_MS = 5_000
/** How long the view is drawn past its first image before its still is taken, ms: its temporal
 *  history and its bounce light converge. */
const CONVERGE_MS = 20_000
/** The least share of the still's pixels drawn brighter than black (`drawnShare`). */
const LEAST_DRAWN = 0.5

const browser = await launchChrome({ headless: true })
try {
  const page = await browser.newPage({ viewport: SIZE, locale: 'en-US' })
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  // The key art this run writes is not there yet the first time: the page's style asks for it.
  page.on('console', (message) => {
    const at = message.location().url
    if (message.type() === 'error' && !at.endsWith('key-art.webp')) errors.push(message.text())
  })
  await page.goto(`${BASE}/${PAGE}?capture`)
  // The page says its opening is over once, and nothing else: a lost GPU or a build that threw
  // leaves the wait to time out, told with the loading screen's line and the page's errors.
  try {
    await page
      .locator('html[data-first-view]')
      .waitFor({ state: 'attached', timeout: SETTLE_WAIT_MS })
  } catch (cause) {
    // A page whose main thread is stuck answers no read: the failure is told all the same.
    const line = await Promise.race([
      page.evaluate(() => document.documentElement.dataset.coverLine ?? null).catch(() => null),
      new Promise<null>((settle) => setTimeout(() => settle(null), LINE_READ_MS).unref()),
    ])
    throw new Error(unopenedMessage(PAGE, errors, line), { cause })
  }
  if (errors.length) throw new Error(`${PAGE}: ${errors.join('; ')}`)
  // The first image shown is not yet the converged one: under a live sky the bounce light's
  // probes keep the view drawing a while, and only a still mostly black is refused.
  await page.waitForTimeout(CONVERGE_MS)
  const drawn = await drawnShare(page, 'canvas#view', 30)
  if (drawn < LEAST_DRAWN)
    throw new Error(`${PAGE}: the still is mostly black (${drawn.toFixed(2)} drawn)`)
  const png = await page.locator('canvas#view').screenshot({ style: RENDER_ONLY })
  // Encoded by the browser's own WebP encoder, the picture read back from the PNG shot.
  const webp = await page.evaluate(
    async ([shot, quality]: [string, number]) => {
      const bitmap = await createImageBitmap(await (await fetch(shot)).blob())
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0)
      const blob = await canvas.convertToBlob({ type: 'image/webp', quality })
      if (blob.type !== 'image/webp') throw new Error(`the browser encoded ${blob.type}`)
      return [...new Uint8Array(await blob.arrayBuffer())]
    },
    [`data:image/png;base64,${png.toString('base64')}`, WEBP_QUALITY] as [string, number],
  )
  await writeFile(ART, Uint8Array.from(webp))
  console.log(`${ART}: ${webp.length} bytes`)
} finally {
  await browser.close()
}
