// The ragdoll's fit view in its page, on the mock device, the compiler run in the page on Hero's
// own sources: a click picks its upper body's capsule and the panel thickens it; the whole
// ragdoll fitted again with a larger least bone has fewer bodies, and back with the compile's
// numbers the compile's own; a body added to a bare bone joins it, the same bone twice is refused
// by the check; a bone the skin does not weigh on fits none; simulated, it falls limp, and paused it
// advances a step at a time.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aimAt, runExample, type ExamplePage } from './page.ts'

/** The picked capsule's radius, metres, as its readout tells it. */
const radius = (page: ExamplePage) => Number(/radius ([\d.]+) m/.exec(page.readout('Capsule'))![1])

/** The pelvis's height, metres. */
const pelvis = (page: ExamplePage) => Number.parseFloat(page.readout('Pelvis height'))

test('a ragdoll picked, edited, fitted again and simulated as in the ragdoll asset tab of the editor', async (t) => {
  const page = await runExample('fitting-a-ragdoll', { crossOriginIsolated: true })
  t.after(() => page.close())
  await page.frames(10)
  assert.equal(page.readout('Bodies'), '17', 'the compile’s fit')
  assert.equal(page.readout('Problems'), 'none')
  assert.equal(page.readout('Selected'), 'nothing')

  // A click on its upper body picks the capsule round it (Hero's chest bone, the role 'spine'); thicker,
  // its radius grows by a fifth.
  const standing = pelvis(page)
  const { x, y } = aimAt(page, { x: 0, y: 1.23, z: 0.1 })
  page.click(x, y)
  assert.match(page.readout('Selected'), /\(spine\), its capsule$/)
  const before = radius(page)
  page.press('Thicker')
  await page.until(() => radius(page) > before, 'a thicker capsule', 30)
  assert.ok(Math.abs(radius(page) / before - 1.2) < 0.02, `${before} m to ${radius(page)} m`)

  // Fitted again by the compiler in the page: a larger least bone joins more bones to their parents.
  page.set('Least bone (m)', 0.25)
  page.press('Fit again')
  await page.until(() => page.readout('Bodies') !== '17', 'fewer bodies', 600)
  assert.ok(Number(page.readout('Bodies')) < 17, `fewer bodies (${page.readout('Bodies')})`)
  page.set('Least bone (m)', 0.07)
  page.press('Fit again')
  await page.until(() => page.readout('Bodies') === '17', 'the compile’s fit again', 600)

  // A body added to a bare bone joins the ragdoll; the same bone again is refused by the check.
  page.set('Bone', 'LeftToes')
  page.press('Add a body')
  await page.until(() => page.readout('Bodies') === '18', 'a body added', 600)
  page.press('Add a body')
  await page.until(() => page.readout('Problems') !== 'none', 'the check’s refusal', 600)
  assert.match(page.readout('Problems'), /one part a bone/)
  assert.equal(page.readout('Bodies'), '18', 'the ragdoll left as it was')
  // A bone no vertex weighs on fits none: `Root`, the joint on the floor above which the hips stand.
  page.set('Bone', 'Root')
  page.press('Add a body')
  await page.until(() => /holds no vertex/.test(page.readout('Problems')), 'no body fits it', 600)
  page.press("Back to the compile's")
  await page.until(() => page.readout('Bodies') === '17', 'the compile’s ragdoll', 60)
  assert.equal(page.readout('Problems'), 'none')

  // Paused, a simulated ragdoll stands still; each step advances it.
  page.set('Paused', true)
  page.set('Simulate', true)
  await page.frames(20)
  const held = pelvis(page)
  await page.frames(20)
  assert.equal(pelvis(page), held, 'paused, nothing moves')
  await t.test('stepped, then run, it falls limp', async () => {
    for (let k = 0; k < 10; k++) page.press('Step')
    await page.frames(5)
    assert.ok(pelvis(page) < held, `ten steps lower (${pelvis(page)} m)`)
    page.set('Paused', false)
    await page.until(() => pelvis(page) < 0.4, 'fallen', 300)
    page.set('Simulate', false)
    await page.frames(5)
    assert.ok(Math.abs(pelvis(page) - standing) < 0.05, 'back on its clip at once')
  })
  assert.deepEqual(page.errors, [])
})
