// How a world comes in, on the mock device once the island is cooked (`pnpm compile:caches`, on a
// machine with a GPU: its HLOD bakes an atlas, so the CI skips this test): each
// switch changes how the world comes in, and the choices are kept for the next load.
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { test } from 'node:test'
import { ROOT } from '../../scripts/engine.ts'
import { runExample } from './page.ts'

const KEPT = 'how-a-world-comes-in'
const ISLAND = 'site/assets/examples/a-world-from-a-world-file/cache/native/full/manifest.json'

test(
  'the switches change the loading display and are kept for the next load',
  { skip: !existsSync(resolve(ROOT, ISLAND)) && 'the island is not cooked (pnpm compile:caches)' },
  async (t) => {
    const page = await runExample('how-a-world-comes-in')
    t.after(() => page.close())
    const world = page.worlds[0] as unknown as { loadingDisplay: Record<string, boolean> }
    assert.equal(world.loadingDisplay.loadingVeil, true)
    page.set('Veil', false)
    page.set('Far mist', false)
    assert.equal(world.loadingDisplay.loadingVeil, false)
    assert.equal(world.loadingDisplay.loadingMist, false)
    const kept = JSON.parse(sessionStorage.getItem(KEPT) ?? '{}')
    assert.deepEqual(kept.choice, { veil: false, mist: false, fade: true, store: true })
    assert.deepEqual(page.errors, [])
  },
)
