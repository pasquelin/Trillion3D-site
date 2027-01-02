import assert from 'node:assert/strict'
import { test } from 'node:test'
import roadmap from '../../content/gallery-roadmap.json' with { type: 'json' }
import { newestFirst, writtenEntries } from './list.ts'

test('every example of the roadmap names the day it was added', () => {
  for (const { id, added } of roadmap.entries) assert.match(added, /^\d{4}-\d{2}-\d{2}$/, id)
})

test('the newest-first list holds every written example once, the last added first', () => {
  const days = newestFirst.map(({ added }) => added)
  assert.deepEqual(days, [...days].sort().reverse())
  assert.deepEqual(
    newestFirst.map(({ id }) => id).sort(),
    writtenEntries.map(({ id }) => id).sort(),
  )
})
