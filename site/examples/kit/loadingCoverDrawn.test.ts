// The loading screen on a page opened for a reader, not a capture: drawn in the kit's layer over
// the page, its key art behind it, faded out before it is taken away.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { installBrowser } from '#engine/bench/dawn/page/dom.ts'

installBrowser({ width: 640, height: 360, ratio: 1 }, 'file:///example.html', [], [])
// The bench's document has no address of its own: the cover reads the capture from it.
Object.assign(document, { location })
const { loadingCover } = await import('./loadingCover.ts')
const { COVER_STYLE } = await import('./coverStyle.ts')
const { overlay } = await import('./overlay.ts')

test("drawn for a reader: the cover in the kit's layer, its key art behind it, its style beside it", () => {
  const cover = loadingCover({ art: 'key-art.webp' })
  const drawn = overlay().querySelector<HTMLElement>('.trillion3d-cover')
  assert.ok(drawn, 'the cover is drawn in the layer')
  assert.equal(drawn.style.backgroundImage, 'url("key-art.webp")')
  const styles = [...(overlay().getRootNode() as ShadowRoot).querySelectorAll('style')]
  assert.ok(
    styles.some((style) => style.textContent === COVER_STYLE),
    'its style is in the layer',
  )
  assert.equal(drawn.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax'), '100')
  void cover.lift()
})

test('lifted, the cover fades out over 900 ms, then is taken away', async () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
    for (const old of overlay().querySelectorAll('.trillion3d-cover')) old.remove()
    const cover = loadingCover({ art: 'key-art.webp' })
    const drawn = overlay().querySelector('.trillion3d-cover')!
    let gone = false
    const lifted = cover.lift().then(() => (gone = true))
    assert.ok(drawn.classList.contains('trillion3d-lifted'), 'its fade starts at once')
    mock.timers.tick(899)
    await Promise.resolve()
    assert.equal(gone, false, 'still fading')
    assert.equal(drawn.parentElement, overlay(), 'still drawn while it fades')
    mock.timers.tick(1)
    await lifted
    assert.equal(drawn.parentElement, null, 'taken away once faded')
  } finally {
    mock.timers.reset()
  }
})
