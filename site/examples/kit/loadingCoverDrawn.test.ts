// The loading screen on a page opened for a reader, not a capture: drawn in the kit's layer over
// the page, its key art behind it, faded out before it is taken away.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { installBrowser } from '#engine/bench/dawn/page/dom.ts'

installBrowser({ width: 640, height: 360, ratio: 1 }, 'file:///example.html', [], [])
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

test('the opening over, the world says nothing more: the line keeps its last step through the fade', () => {
  for (const old of overlay().querySelectorAll('.trillion3d-cover')) old.remove()
  const said = {
    step: 'pages',
    words: 'Loading the pages of the view',
    completed: null,
    total: null,
    progress: 0.9,
    waiting: true,
    opening: true,
    fault: null,
  }
  const hooks = new Set<(state: typeof said) => void>()
  const world = {
    drawing: true,
    loading: said,
    onLoading: (hook: (state: typeof said) => void) => (hooks.add(hook), () => hooks.delete(hook)),
  }
  const cover = loadingCover({ art: 'key-art.webp' })
  cover.hold(world as never)
  const line = overlay().querySelector('.trillion3d-cover p')!
  assert.equal(line.textContent, 'Loading the pages of the view')
  for (const hook of [...hooks]) hook({ ...said, step: null as never, words: '', opening: false })
  assert.equal(line.textContent, 'Loading the pages of the view', 'kept while the cover fades')
  void cover.lift()
})
