import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copyChanged } from './copy-changed.ts'

test('a copy, a clone or not, has its source’s bytes and time, and is not made again while they hold', (t) => {
  const folder = mkdtempSync(join(tmpdir(), 'copy-changed-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const from = join(folder, 'cache.bin'),
    to = join(folder, 'out', 'cache.bin')
  writeFileSync(from, Buffer.from([1, 2, 3, 4]))
  utimesSync(from, new Date(1_000_000), new Date(2_000_000))
  copyChanged(from, to)
  assert.deepEqual(readFileSync(to), readFileSync(from))
  assert.equal(Math.floor(statSync(to).mtimeMs), 2_000_000)
  // A copy left as is: a change behind its back, its size and time kept, is not overwritten.
  writeFileSync(to, Buffer.from([9, 9, 9, 9]))
  utimesSync(to, new Date(1_000_000), new Date(2_000_000))
  copyChanged(from, to)
  assert.deepEqual([...readFileSync(to)], [9, 9, 9, 9])
  // A source changed is copied again, its new bytes over the clone's.
  writeFileSync(from, Buffer.from([5, 6, 7, 8, 9]))
  copyChanged(from, to)
  assert.deepEqual([...readFileSync(to)], [5, 6, 7, 8, 9])
  assert.deepEqual([...readFileSync(from)], [5, 6, 7, 8, 9])
})
