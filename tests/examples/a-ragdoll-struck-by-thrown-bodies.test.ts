// The ragdoll struck by thrown bodies, in its page on the mock device: the mannequin stands on its
// stage; a heavy ball thrown at its chest strikes it, the contact naming it, and it steps or falls;
// Reset clears the floor and stands it back on its spot.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

/** What the engine owes this page before its blows can be proved. */
const WAITS =
  'waits for the engine: lot 1286-skinned-no-static-collider, a contact naming the ragdoll’s model, a launch velocity kept'

test('a ball thrown at a standing ragdoll strikes it', async (t) => {
  const page = await runExample('a-ragdoll-struck-by-thrown-bodies')
  t.after(() => page.close())
  await page.frames(20)
  assert.equal(page.readout('State'), 'standing')
  await t.test('the ball strikes its chest, and it steps or falls', { todo: WAITS }, async () => {
    page.set('Mass (kg)', 40)
    page.press('Throw a ball')
    await page.until(
      () => page.readout('Struck by').startsWith('a ball'),
      'the ball strikes it',
      60,
    )
    await page.until(
      () => /stumbled|lost its balance/.test(page.readout('Events')),
      'a step, or its balance lost',
      120,
    )
  })
  page.press('Throw a crate')
  await page.frames(30)
  page.press('Reset')
  await page.frames(30)
  assert.deepEqual(page.errors, [])
})
