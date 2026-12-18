import { execFile } from 'node:child_process'
import { mkdir, readFile, rename } from 'node:fs/promises'
import { promisify } from 'node:util'
import { resolve } from 'node:path'
import { launchChrome } from '../chrome.ts'
import { startDocsServer } from './serve.ts'
import { leastDrawn, openExample, RENDER_ONLY, thumbnailDelay } from './examples/capture.ts'
import { pageSource, readyEntries, SMALL_THUMBNAIL_WIDTH } from '../../site/app/examples/list.ts'

const encode = promisify(execFile)

/** Puts the capture `taken` at `base`.png with its WebP copies, the size taken and half of it for
 *  a small screen: all three written aside first, then moved in together, so a failed encoding
 *  never leaves a new PNG beside the copies of the old one. */
async function placeCapture(taken: string, base: string) {
  const options = ['-quiet', '-q', '80', '-m', '6', '-sharp_yuv']
  const small = String(SMALL_THUMBNAIL_WIDTH)
  const files = [
    [taken, `${base}.png`],
    [`${taken}.webp`, `${base}.webp`],
    [`${taken}-${small}.webp`, `${base}-${small}.webp`],
  ]
  // A height of 0 keeps the capture's proportions.
  await Promise.all([
    encode('cwebp', [...options, taken, '-o', files[1][0]]),
    encode('cwebp', [...options, '-resize', small, '0', taken, '-o', files[2][0]]),
  ])
  for (const [from, to] of files) await rename(from, to)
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
    const taken = resolve(out, `.${entry.id}.taken.png`)
    await page.locator('canvas#view').screenshot({ path: taken, style: RENDER_ONLY })
    await placeCapture(taken, resolve(out, entry.id))
    await page.close()
    console.log(entry.id)
  }
} finally {
  await browser.close()
  await new Promise((done) => server.close(done))
}
