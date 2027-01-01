// What loads first, on the mock device: the empty cabinet first, then every vase at once, the blue
// ones alone with the priority chosen, and the vases of before gone when it is shown again.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

interface Vase {
  loadPriority?: number | null
  geometry?: { attributes: { position: { count: number } } }
}

test('the chosen vases carry the priority, and showing again leaves no vase behind', async (t) => {
  const page = await runExample('what-loads-first')
  t.after(() => page.close())
  const world = page.worlds[0] as unknown as {
    scene: { children: Vase[] }
    awaitPages(): Promise<unknown>
  }
  const { scene } = world
  const vases = () =>
    scene.children.filter((node) => (node.geometry?.attributes.position.count ?? 0) > 10_000)
  await page.until(() => vases().length === 28, 'the vases')
  const first = vases()
  assert.equal(first.filter(({ loadPriority }) => loadPriority === 0).length, 6)
  page.set('Load priority', 'deferred')
  assert.equal(vases().length, 0)
  page.set('Blue vases', 'topShelf')
  await page.until(() => vases().length === 28, 'the vases')
  assert.equal(vases().filter(({ loadPriority }) => loadPriority === 255).length, 7)
  assert.equal(
    vases().some((vase) => first.includes(vase)),
    false,
  )
  // The world has taken them in: a page left while it does refuses the session it opens again.
  let drawn = false
  void world.awaitPages().then(() => (drawn = true))
  await page.until(() => drawn, 'the vases drawn')
  assert.deepEqual(page.errors, [])
})
