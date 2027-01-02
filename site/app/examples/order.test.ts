import assert from 'node:assert/strict'
import { test } from 'node:test'
import { newestFirst, writtenEntries } from './list.ts'

test('the newest-first list holds every written example once, each dated, the last added first', () => {
  const days = newestFirst.map(({ id, added }) => {
    assert.match(added ?? '', /^\d{4}-\d{2}-\d{2}$/, `${id} has no \`added\` day in the roadmap`)
    return added
  })
  assert.deepEqual(days, [...days].sort().reverse())
  assert.deepEqual(
    newestFirst.map(({ id }) => id).sort(),
    writtenEntries.map(({ id }) => id).sort(),
  )
})
