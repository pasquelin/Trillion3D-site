import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Engine } from './engineTypes.ts'
import { loadingLine, opened } from './loadingCover.ts'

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
