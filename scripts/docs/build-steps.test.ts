import assert from 'node:assert/strict'
import test from 'node:test'
import { buildSteps } from './site.ts'

test('a step the build no longer has fails the build rather than build nothing', async () => {
  await assert.rejects(
    buildSteps('/nowhere', '/nowhere', false, ['no such step']),
    /no step no such step in the build's code now: restart docs:dev/,
  )
})
