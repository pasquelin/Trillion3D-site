// The path-traced reference in its page, on the mock device: the world is made with the path
// tracer and its wiper on. Its passes waiting, the page is held out of the gallery.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

test('the path tracer beside the real-time image, split at the pointer', async (t) => {
  const page = await runExample('a-path-traced-reference')
  t.after(() => page.close())
  await page.frames(10)
  assert.equal(page.banner().title, 'A path-traced reference')
  assert.deepEqual(page.errors, [])

  await t.test(
    "the path tracer's passes run",
    {
      todo: 'waits for the engine: on the mock device the path tracer draws nothing (preparePathTracing returns before its passes), to see in Chrome',
    },
    async () => {
      await page.frames(60)
      const traced = page.gpu.computePipelines.filter(({ label }) =>
        /path tracer/.test(String(label)),
      )
      assert.ok(traced.length > 0, 'a path tracer pipeline made')
    },
  )
})
