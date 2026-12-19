import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { OVERLAY_Z_INDEX } from './overlay.ts'

// The consent panel is loaded from www.pasquelin.com/shared/consent.v1.js with this z-index.
const CONSENT_Z_INDEX = 2147483000

test('the example layer stays under the consent panel', () => {
  assert.ok(OVERLAY_Z_INDEX < CONSENT_Z_INDEX)
})

test('the layer takes its stacking order from that constant', () => {
  const source = readFileSync(new URL('./overlay.ts', import.meta.url), 'utf8')
  assert.match(source, /z-index:\$\{OVERLAY_Z_INDEX\}/)
})
