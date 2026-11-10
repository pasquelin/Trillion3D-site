// The active ragdoll in its page, on the mock device, its physics on a worker thread: the mannequin
// the compiler fitted stands on its own; a click on it pushes the part it meets; a hard shove fells
// it — it loses its balance, falls, comes to rest — and it gets up again by the clip of the side it
// lies on; limp, it stays down.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { aimAt, median, runExample, type ExamplePage } from './page.ts'

/** Every event the ragdoll tells from now on, read off its readout as each frame runs. */
function listen(page: ExamplePage) {
  const heard: string[] = []
  let last = page.readout('Events')
  const frames = async (count: number) => {
    for (let frame = 0; frame < count; frame++) {
      await page.frames(1)
      const now = page.readout('Events')
      if (now !== last) heard.push(now.split(' → ').at(-1)!)
      last = now
    }
  }
  const until = async (event: string, most: number) => {
    for (let frame = 0; !heard.includes(event); frame++) {
      if (frame >= most) throw new Error(`no '${event}' within ${most} frames: ${heard.join(', ')}`)
      await frames(1)
    }
  }
  return { heard, frames, until }
}

test('an active ragdoll stands on its own feet on its stage', async (t) => {
  const page = await runExample('a-ragdoll-that-gets-back-up')
  t.after(() => page.close())
  assert.equal(page.readout('Parts'), '18', 'the ragdoll the compiler fitted: 18 capsules')
  const events = listen(page)
  const times: number[] = []
  for (let frame = 0; frame < 120; frame++) times.push(...(await page.frames(1)))
  assert.equal(page.readout('State'), 'standing', 'it stands on its own feet')
  assert.equal(events.heard.length, 0, 'nothing told while nothing struck it')

  await t.test(
    'pushed it steps, shoved it falls bracing, rests and gets back up; limp it stays down',
    { todo: 'waits for the engine lot 1286-skinned-no-static-collider' },
    async () => {
      // A light push where the click meets its chest: it staggers, a step to catch it.
      page.set('Push', 60)
      const { x, y } = aimAt(page, { x: 0, y: 1.4, z: 0.05 })
      page.click(x, y)
      await events.frames(120)
      assert.ok(
        events.heard.includes('stumbled'),
        `a step to catch the push (${events.heard.join(', ')})`,
      )

      // A hard shove: it loses its balance, falls, rests, and gets up.
      page.set('Push', 200)
      page.press('Shove')
      await events.until('fallen', 240)
      assert.ok(events.heard.includes('lost its balance'), events.heard.join(', '))
      await events.until('at rest', 600)
      await events.until('got up', 600)
      await page.until(() => page.readout('State') === 'standing', 'standing again', 240)

      // Limp, it stays down; active again with its get-up at 0, it lies where it fell.
      page.set('Mode', 'limp')
      page.press('Shove')
      await events.until('fallen', 240)
      const fallenLimp = events.heard.length
      await events.frames(420)
      assert.ok(!events.heard.slice(fallenLimp).includes('got up'), 'limp, it never gets up')
      assert.equal(page.readout('State'), 'lying')
    },
  )
  assert.deepEqual(page.errors, [])
  t.diagnostic(`main thread a frame on the mock: median ${median(times).toFixed(2)} ms`)
})
