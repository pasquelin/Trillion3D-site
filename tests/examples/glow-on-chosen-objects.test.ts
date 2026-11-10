// The chosen shapes in their page, on the mock device: each button draws its shape into the
// custom depth with its team's stencil value, or lets it go; the outline material compiles with no
// refusal and joins the image.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, sceneNode } from './page.ts'

type Chosen = { renderCustomDepth: boolean; customDepthStencilValue: number }

test('chosen objects drawn into the custom depth and stencil, outlined by a post material', async (t) => {
  const page = await runExample('glow-on-chosen-objects')
  t.after(() => page.close())
  await page.until(() => page.readout('Refusals compiling it') !== '', 'the graph checked', 300)
  assert.equal(page.banner().title, 'Glow on chosen objects')
  assert.equal(page.readout('Refusals compiling it'), '0')
  assert.equal(page.readout('Chosen'), '3')
  const box = sceneNode(page, 'box') as unknown as Chosen
  assert.equal(box.renderCustomDepth, false)
  assert.equal(box.customDepthStencilValue, 2)

  page.press('2: the box')
  await page.frames(2)
  assert.equal(box.renderCustomDepth, true)
  assert.equal(page.readout('Chosen'), '4')
  page.press('1: the knot')
  await page.frames(2)
  assert.equal(page.readout('Chosen'), '3')
  assert.deepEqual(page.errors, [])
})
