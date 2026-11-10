// The picture printed in place in its page, on the mock device: each frame's rows go up to the
// GPU alone — a write of the picture's width and as many rows as the frame printed —, the whole
// picture only when asked; and the print starts again.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

/** The rows of each texture write of the picture's width since `from`, by their height. */
function rowWrites(page: ExamplePage, from: number) {
  return page.gpu.textureWrites.slice(from).flatMap(({ size }) => {
    const [width, height] = Array.isArray(size)
      ? size
      : [(size as GPUExtent3DDict).width, (size as GPUExtent3DDict).height ?? 1]
    return width === 512 ? [height] : []
  })
}

const printed = (page: ExamplePage) => Number.parseInt(page.readout('Rows printed'), 10)

test("a picture's rows written in place go up alone", async (t) => {
  const page = await runExample('a-texture-updated-in-place')
  t.after(() => page.close())
  await page.frames(5)
  assert.equal(page.banner().title, 'A texture updated in place')
  const from = page.gpu.textureWrites.length
  const before = printed(page)
  await page.frames(10)
  assert.ok(printed(page) > before, 'the print goes on')
  assert.equal(page.readout('Sent this frame'), '8 KB', 'four rows of 512 texels')
  const heights = rowWrites(page, from)
  assert.ok(heights.length > 0, 'rows written')
  assert.ok(
    heights.every((rows) => rows <= 4),
    `the rows alone go up (${heights.join(', ')})`,
  )

  page.set('Send the whole picture', true)
  const whole = page.gpu.textureWrites.length
  await page.frames(5)
  assert.ok(rowWrites(page, whole).includes(512), 'the whole picture goes up')
  assert.equal(page.readout('Sent this frame'), '1,024 KB')

  page.press('Print again')
  await page.frames(2)
  assert.ok(printed(page) <= 8, 'printed again from the start')
  assert.deepEqual(page.errors, [])
})
