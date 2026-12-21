import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installBrowser } from '#engine/bench/dawn/page/dom.ts'
import type { Engine } from './engineTypes.ts'
import { loadingCover, loadingLine, opened } from './loadingCover.ts'

// A capture's page (`?capture`): the cover runs all the same, drawn nowhere.
installBrowser({ width: 640, height: 360, ratio: 1 }, 'file:///example.html?capture', [], [])
// The bench's document has no address of its own: the cover reads the capture from it.
Object.assign(document, { location })

/** Where a world's opening stands, as `world.loading` says it. */
const loading = (fields: Partial<Engine.WorldLoading>): Engine.WorldLoading => ({
  step: 'pages',
  words: 'Loading the pages of the view',
  completed: null,
  total: null,
  progress: 0.5,
  waiting: true,
  opening: true,
  fault: null,
  ...fields,
})

test("the line: the step in the page's words, else the engine's, the fault over both", () => {
  const given = { pages: 'Chargement des pages de la vue', fault: '{message} — {code}' }
  assert.equal(loadingLine(loading({}), given), 'Chargement des pages de la vue')
  assert.equal(loadingLine(loading({ step: 'image', words: 'Drawing' }), given), 'Drawing')
  assert.equal(loadingLine(loading({ step: null, words: '' }), given), '')
  const fault = { code: 'deviceLost', message: 'The device was lost' }
  assert.equal(loadingLine(loading({ fault }), given), 'The device was lost — deviceLost')
  assert.equal(loadingLine(loading({ fault }), {}), 'The device was lost (deviceLost)')
})

/** A world whose loading the test tells, and how many hear it. */
function toldWorld(first: Engine.WorldLoading) {
  const hooks = new Set<(state: Engine.WorldLoading) => void>()
  const world = {
    loading: first,
    onLoading(hook: (state: Engine.WorldLoading) => void) {
      hooks.add(hook)
      return () => void hooks.delete(hook)
    },
    tell(state: Engine.WorldLoading) {
      world.loading = state
      for (const hook of [...hooks]) hook(state)
    },
    hooks,
  }
  return world
}

test('the opening is over at its first image shown, at once if it already was', async () => {
  const world = toldWorld(loading({}))
  let over: Engine.WorldLoading | null = null
  const waited = opened(world).then((state) => (over = state))
  world.tell(loading({ progress: 0.9, step: 'image' }))
  await Promise.resolve()
  assert.equal(over, null, 'still opening')
  world.tell(loading({ progress: 1, opening: false, waiting: false, step: null }))
  assert.equal((await waited).progress, 1)
  assert.equal(world.hooks.size, 0, 'no listener left behind')
  assert.equal((await opened(world)).opening, false)
  assert.equal(world.hooks.size, 0)
})

test('a fault does not end the wait: the opening is over once a frame or a new opening clears it', async () => {
  const world = toldWorld(loading({}))
  let over: Engine.WorldLoading | null = null
  const waited = opened(world).then((state) => (over = state))
  const fault = { code: 'deviceLost', message: 'The device was lost' }
  world.tell(loading({ fault, waiting: false, step: null }))
  await Promise.resolve()
  assert.equal(over, null, 'a fault stands: still waiting')
  world.tell(loading({ progress: 1, opening: false, waiting: false, step: null }))
  assert.equal((await waited).fault, null)
  assert.equal(world.hooks.size, 0, 'no listener left behind')
})

test('held, the world draws no image while the page builds it: the cover waits for the first after', async () => {
  // A world whose frames show its first image only while it draws (`world.drawing`), as the
  // engine's: a frame lived without its image shows none.
  const world = Object.assign(toldWorld(loading({})), {
    drawing: true,
    frame() {
      if (world.drawing) world.tell(loading({ progress: 1, opening: false, waiting: false }))
    },
  })
  const cover = loadingCover({ art: 'key-art.webp' })
  cover.hold(world)
  world.frame()
  assert.equal(world.loading.opening, true, 'no image shown while the page builds the world')
  let over = false
  const waited = cover.ready(world).then(() => (over = true))
  assert.equal(world.drawing, true, 'its drawing given back once built')
  await new Promise((done) => setTimeout(done))
  assert.equal(over, false, 'the cover waits for the image drawn after the build')
  world.frame()
  await waited
  assert.equal(document.documentElement.dataset.firstView, 'shown')
  await cover.lift()
})

test("for a capture, the cover's line is said on the document, where the capture reads a stalled opening", () => {
  const fault = { code: 'deviceLost', message: 'The device was lost' }
  const world = Object.assign(toldWorld(loading({ fault, waiting: false })), { drawing: true })
  const cover = loadingCover({ art: 'key-art.webp' })
  cover.hold(world)
  assert.equal(document.documentElement.dataset.coverLine, 'The device was lost (deviceLost)')
  world.tell(loading({}))
  assert.equal(document.documentElement.dataset.coverLine, 'Loading the pages of the view')
  void cover.lift()
})

test('a fault gone, a state with nothing to say empties the line: no fault stays said after it', () => {
  const fault = { code: 'deviceLost', message: 'The device was lost' }
  const world = Object.assign(toldWorld(loading({ fault, waiting: false })), { drawing: true })
  const cover = loadingCover({ art: 'key-art.webp' })
  cover.hold(world)
  assert.equal(document.documentElement.dataset.coverLine, 'The device was lost (deviceLost)')
  world.tell(loading({ step: null, words: '' }))
  assert.equal(document.documentElement.dataset.coverLine, '')
  void cover.lift()
})
