// One material function called by three materials and one parameter collection in their page, on
// the mock device: the three graphs call the function, the snow the collection holds rises and
// falls as the buttons ask, and the wetness slider writes the collection.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

const percent = (text: string) => Number.parseInt(text, 10)

test('one function in three materials, the weather of one collection', async (t) => {
  const page = await runExample('snow-from-one-function')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'Snow from one function')
  assert.equal(page.readout('Materials calling the function'), '3')
  await page.until(() => page.readout("Stone's pixel instructions") !== '', 'the stone costed', 120)
  assert.ok(Number(page.readout("Stone's pixel instructions")) > 0)
  assert.equal(page.readout('Snow (collection)'), '0 %')

  page.press('Let it snow')
  await page.until(() => page.readout('Snow (collection)') === '100 %', 'the snow fallen', 400)
  page.press('Thaw')
  await page.until(() => page.readout('Snow (collection)') === '0 %', 'the snow thawed', 400)

  page.set('Wetness', 0.6)
  await page.frames(2)
  assert.equal(percent(page.readout('Wetness (collection)')), 60)
  assert.deepEqual(page.errors, [])
})
