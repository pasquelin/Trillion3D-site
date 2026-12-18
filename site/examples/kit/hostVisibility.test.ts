import assert from 'node:assert/strict'
import { test } from 'node:test'
import { holdFrames, type FrameView } from './hostVisibility.ts'

/** A view whose display frames run when the test says: `tick` runs the callbacks due. */
function aView() {
  let next = 0
  const due = new Map<number, FrameRequestCallback>()
  const view: FrameView = {
    requestAnimationFrame: (callback) => (due.set(++next, callback), next),
    cancelAnimationFrame: (id) => void due.delete(id),
  }
  const tick = (time: number) => {
    const now = [...due.values()]
    due.clear()
    for (const callback of now) callback(time)
  }
  return { view, tick, pending: () => due.size }
}

test('a frame its host hides runs no display frame, and runs the held ones once shown', () => {
  const { view, tick } = aView()
  const hold = holdFrames(view)
  const ran: number[] = []
  view.requestAnimationFrame((time) => ran.push(time))
  tick(1)
  assert.deepEqual(ran, [1])
  hold.hidden = true
  view.requestAnimationFrame((time) => ran.push(time))
  tick(2)
  tick(3)
  assert.deepEqual(ran, [1], 'nothing runs while hidden')
  hold.hidden = false
  tick(4)
  assert.deepEqual(ran, [1, 4], 'the held callback runs on the next display frame')
})

test('a held callback cancelled never runs, and one shown then hidden again stays held', () => {
  const { view, tick, pending } = aView()
  const hold = holdFrames(view)
  const ran: string[] = []
  hold.hidden = true
  const cancelled = view.requestAnimationFrame(() => ran.push('cancelled'))
  view.requestAnimationFrame(() => ran.push('kept'))
  tick(1)
  view.cancelAnimationFrame(cancelled)
  hold.hidden = false
  hold.hidden = true
  tick(2)
  assert.deepEqual(ran, [])
  hold.hidden = false
  tick(3)
  assert.deepEqual(ran, ['kept'])
  assert.equal(pending(), 0)
})
