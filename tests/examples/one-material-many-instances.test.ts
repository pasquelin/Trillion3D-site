// One parent material and its instances in their page, on the mock device: an instance reads
// every value it writes none of from its parent, so the parent's stripes reach the instances that
// have none of their own; gold drops its own roughness for the parent's and takes it back; and the
// middle bust's placement wears each instance in its first slot in turn, then its file's again.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

test("an instance follows its parent's values, writes its own, and dresses a model's slot", async (t) => {
  const page = await runExample('one-material-many-instances')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'One material, many instances')
  assert.equal(page.readout("Following the parent's stripes"), '3 / 4', 'gold writes its own')
  assert.equal(page.readout("Navy's stripes (the parent's)"), '6')

  page.set("Parent's stripes", 10)
  await page.frames(2)
  assert.equal(page.readout("Navy's stripes (the parent's)"), '10', "navy reads the parent's")

  assert.match(page.readout("Gold's own values"), /roughness/)
  page.press("Gold: own roughness or the parent's")
  await page.frames(2)
  assert.doesNotMatch(page.readout("Gold's own values"), /roughness/)
  assert.equal(page.readout("Gold's roughness"), '0.50', "the parent's roughness")
  page.press("Gold: own roughness or the parent's")
  await page.frames(2)
  assert.equal(page.readout("Gold's roughness"), '0.25', 'its own again')

  assert.ok(Number(page.readout('Bust material slots')) >= 1)
  assert.match(page.readout('Middle bust wears'), /\(from the file\)$/)
  const worn = []
  for (let n = 0; n < 5; n++) {
    page.press('Dress the middle bust')
    await page.frames(2)
    worn.push(page.readout('Middle bust wears'))
  }
  assert.deepEqual(worn.slice(0, 4), ['clay', 'gold', 'navy', 'mint'])
  assert.match(worn[4], /\(from the file\)$/, "its file's material back after the last")
  assert.deepEqual(page.errors, [])
})
