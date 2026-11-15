import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Engine } from './engineTypes.ts'
import { barShare, progressShare, settledImage } from './loadingCover.ts'

test("the bar: the steps done, then the current one's share of its weight", () => {
  const weights = [1, 3, 1]
  assert.equal(barShare(weights, 0, 0), 0)
  assert.equal(barShare(weights, 1, 0.5), 0.5)
  assert.equal(barShare(weights, 2, 1), 1)
  assert.equal(barShare(weights, 1, 7), 0.8, 'a share past its step fills that step only')
  assert.equal(barShare([], 0, 1), 0)
})

test("a job's progress: its count against a total that may still grow, a file's bytes aside", () => {
  assert.equal(progressShare({ phase: 'bytes', completed: 10, total: 10 }), null)
  assert.equal(progressShare({ phase: 'manifest' }), null)
  assert.equal(progressShare({ phase: 'resources', completed: 0, total: 0 }), null)
  const first = progressShare({ phase: 'resources', completed: 1, total: 1 })!,
    later = progressShare({ phase: 'resources', completed: 90, total: 100 })!
  assert.ok(first < 0.25, `the first file of one asked fills ${first} of its step`)
  assert.ok(later > 0.85 && later < 1, `ninety of a hundred fill ${later}`)
})

/** An image of the why reader's window, as `settledImage` reads it. */
const image = (fields: Partial<Engine.WhyImage>) =>
  ({ role: 'main', verdict: 'drawn', reasons: [], term: null, ...fields }) as Engine.WhyImage

test("a settled image: the main view's, held still or drawn with nothing left to settle", () => {
  assert.ok(settledImage(image({ verdict: 'still' })))
  assert.ok(settledImage(image({ verdict: 'noiseFinal' })))
  assert.ok(settledImage(image({})), 'drawn, nothing unsettled')
  assert.ok(settledImage(image({ term: 'clouds' })), 'drawn again by moving clouds, settled')
  assert.ok(!settledImage(image({ reasons: ['texturesPending'] })))
  assert.ok(!settledImage(image({ term: 'taaConverging' })), 'its history still converging')
  assert.ok(!settledImage(image({ verdict: 'heldOnAnswer' })), 'held on a program')
  assert.ok(!settledImage(image({ verdict: 'withheld' })), 'drawn before the view loaded')
  assert.ok(!settledImage(image({ role: 'skyFace', verdict: 'still' })), "not the main view's")
})
