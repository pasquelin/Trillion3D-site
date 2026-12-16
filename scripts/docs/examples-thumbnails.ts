import { execFile } from 'node:child_process'
import { mkdir, readFile } from 'node:fs/promises'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { launchChrome } from '../chrome.ts'
import { startDocsServer } from './serve.ts'
import { leastDrawn, openExample, RENDER_ONLY, thumbnailDelay } from './examples/capture.ts'
import { pageSource, readyEntries, SMALL_THUMBNAIL_WIDTH } from '../../site/app/examples/list.ts'

const encode = promisify(execFile)

/** The WebP copies of the capture `png`: the size taken, and half of it for a small screen. */
async function writeWebp(png: string) {
  const base = png.slice(0, -'.png'.length)
  const options = ['-quiet', '-q', '80', '-m', '6', '-sharp_yuv']
  const small = String(SMALL_THUMBNAIL_WIDTH)
  // A height of 0 keeps the capture's proportions.
  await Promise.all([
    encode('cwebp', [...options, png, '-o', `${base}.webp`]),
    encode('cwebp', [...options, '-resize', small, '0', png, '-o', `${base}-${small}.webp`]),
  ])
}

/**
 * Captures every example at the moment it declares (`thumbnailDelay`), one size for all, into
 * `site/assets/examples/thumbnails/<id>.png` — the cards of the Examples page — with the WebP copies
 * the pages show beside it, `<id>.webp` and the half-size `<id>-400.webp` (`thumbnailSet`), written
 * by `cwebp` (Homebrew's `webp`); the PNG stays the picture shared. The render alone:
 * the example's panels and its credit line are hidden. Arguments limit the run to the examples
 * they name, every changed page in one run.
 */
const site = resolve(import.meta.dirname, '../../site'),
  out = resolve(site, 'assets/examples/thumbnails'),
  only = process.argv.slice(2),
  entries = readyEntries.filter(({ id }) => !only.length || only.includes(id))
// The WebP copies are written after each capture: a machine without the encoder stops here, before
// a PNG is replaced and left without its copies.
await encode('cwebp', ['-version'])
await mkdir(out, { recursive: true })
const { server, port } = await startDocsServer()
const browser = await launchChrome({ headless: true })
try {
  for (const entry of entries) {
    // 16:10, sharp on a card at twice its size.
    const { page, errors, drawn } = await openExample(browser, port, entry, {
      width: 800,
      height: 500,
    })
    if (errors.length || drawn < leastDrawn(entry.id))
      throw new Error(`${entry.id}: ${errors.join('; ') || 'blank'}`)
    const html = await readFile(resolve(site, pageSource(entry)), 'utf8')
    await page.waitForTimeout(thumbnailDelay(html) * 1000)
    const png = resolve(out, `${entry.id}.png`)
    await page.locator('canvas#view').screenshot({ path: png, style: RENDER_ONLY })
    await writeWebp(png)
    await page.close()
    console.log(entry.id)
  }
} finally {
  await browser.close()
  await new Promise((done) => server.close(done))
}
