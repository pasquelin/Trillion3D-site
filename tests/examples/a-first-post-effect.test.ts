// The comic book post effect in its page, on the mock device: the graph compiles with no refusal,
// the material joins the image, its parameters follow the panel, and the effect leaves the image
// and comes back, by the button or at a weight of 0.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

test('a post-process material joins the image, set by its parameters and its weight', async (t) => {
  const page = await runExample('a-first-post-effect')
  t.after(() => page.close())
  await page.until(() => page.readout('Refusals compiling it') !== '', 'the graph checked', 300)
  assert.equal(page.banner().title, 'A first post effect')
  assert.equal(page.readout('Refusals compiling it'), '0')
  assert.equal(page.readout('Post materials in the image'), '1')

  page.press('Effect on or off')
  await page.frames(2)
  assert.equal(page.readout('Post materials in the image'), '0')
  page.press('Effect on or off')
  await page.frames(2)
  assert.equal(page.readout('Post materials in the image'), '1')

  page.set('Weight', 0)
  await page.frames(2)
  assert.equal(page.readout('Post materials in the image'), '0', 'a weight of 0 takes it out')
  page.set('Weight', 0.5)
  page.set('Colour bands', 6)
  await page.frames(5)
  assert.equal(page.readout('Post materials in the image'), '1')
  assert.deepEqual(page.errors, [])
})
