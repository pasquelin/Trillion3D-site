// Hero getting up, in its page on the mock device, its physics on a worker thread: it stands, a
// knock fells it, and it gets back on its feet by its clip or by its own muscles; hurt, it writhes
// and stays down.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { median, runExample, type ExamplePage } from './page.ts'

/** The line the page shows once Hero is back up, with its seconds. */
const backUp = /^Back on its feet in [\d.,]+ s ✓$/

/** Knock Hero down, then wait for the line that says it is up again. */
async function knockAndWaitUp(page: ExamplePage, what: string) {
  page.press('Knock it down (Space)')
  await page.until(() => backUp.test(page.readout('Hero')), what, 1200)
}

test('Hero gets up by its clip or its muscles, or stays down when hurt', async (t) => {
  const page = await runExample('a-ragdoll-that-gets-back-up')
  t.after(() => page.close())
  // The page knocks Hero down by itself one second in: Reset puts it back standing on its spot.
  page.press('Reset (R)')
  const times = await page.frames(60)
  assert.equal(page.readout('Hero'), 'Standing', 'it stands once reset')

  await t.test('knocked down, it gets back on its feet with its clip', async () => {
    await knockAndWaitUp(page, 'back on its feet by its clip')
  })

  await t.test('knocked down again, it gets up by its own muscles', async () => {
    page.set('After the fall', 'riseUnaided')
    await page.until(() => !backUp.test(page.readout('Hero')), 'knocked down again', 600)
    await page.until(
      () => backUp.test(page.readout('Hero')),
      'back on its feet by its muscles',
      1200,
    )
  })

  await t.test('hurt, it writhes and stays down', async () => {
    page.set('After the fall', 'writhe')
    await page.until(
      () => page.readout('Hero') === 'Lying still — it stays down',
      'lying still, staying down',
      1200,
    )
  })

  assert.deepEqual(page.errors, [])
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
