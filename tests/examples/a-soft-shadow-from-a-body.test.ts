// The body shadow in its page, on the mock device: two figures alike but for the shadow only one
// casts, each piece carrying its shape, and the panel writing the world's and the pieces' settings.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample } from './page.ts'

interface Piece {
  shadowCapsules?: { kind: string }[] | null
  castCapsuleIndirectShadow?: boolean
  castCapsuleDirectShadow?: boolean
  capsuleIndirectShadowMinVisibility?: number
}

test('one figure of two casts its body shadow, set from the panel', async (t) => {
  const page = await runExample('a-soft-shadow-from-a-body')
  t.after(() => page.close())
  await page.frames(3)
  const world = page.worlds[0] as unknown as {
    scene: { traverse(each: (node: Piece) => void): void }
    shadows: { bodyShadows: boolean; bodyMaxIndirectOcclusionDistance: number }
  }
  const pieces: Piece[] = []
  world.scene.traverse((node) => {
    if (node.shadowCapsules?.length) pieces.push(node)
  })
  const casting = pieces.filter((piece) => piece.castCapsuleIndirectShadow)
  assert.equal(page.readout('Shapes'), String(casting.length))
  assert.equal(pieces.length, casting.length * 2, 'the other figure has the same shapes')
  assert.ok(casting.every((piece) => piece.castCapsuleDirectShadow))

  assert.equal(world.shadows.bodyShadows, true)
  page.set('Reach (m)', 3)
  assert.equal(world.shadows.bodyMaxIndirectOcclusionDistance, 3)
  page.set('Least light', 0.5)
  assert.ok(casting.every((piece) => piece.capsuleIndirectShadowMinVisibility === 0.5))
  page.set('Pose', 'walking')
  await page.frames(3)
  page.set('Body shadow', false)
  assert.equal(world.shadows.bodyShadows, false)
  assert.deepEqual(page.errors, [])
})
