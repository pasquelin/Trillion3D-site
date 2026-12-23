// The glide and the toggle that shows it: a viewer's press ends the glide and unticks the toggle,
// once, without the page's `onChange`; the page's own stop leaves the toggle to the page.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { opening } from './opening.ts'

test('a press on the canvas unticks the toggle of the glide it ends', () => {
  const canvas = new EventTarget(),
    written: unknown[][] = []
  const world = { canvas, onFrame: () => () => {}, invalidate() {} }
  const glide = opening(world as never, () => {})
  glide.shownBy({ set: (...call) => void written.push(call) }, 'turn')

  canvas.dispatchEvent(new Event('pointerdown'))
  assert.equal(glide.gliding, false)
  assert.deepEqual(written, [['turn', false, { onChange: false }]])
  canvas.dispatchEvent(new Event('wheel'))
  assert.equal(written.length, 1, 'a glide already over writes nothing')

  glide.restart()
  glide.stop()
  canvas.dispatchEvent(new Event('pointerdown'))
  assert.equal(written.length, 1, 'stopped by the page')
  glide.restart()
  canvas.dispatchEvent(new Event('wheel'))
  assert.equal(written.length, 2, 'and again once it flies again')
})
