import test from 'node:test'
import assert from 'node:assert/strict'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { brotliDecompressSync } from 'node:zlib'
import { compressCacheFolders, uncompressed } from './compress-cache-objects.ts'

const LOGS = resolve(import.meta.dirname, '../.worktrees/logs')

test('a cache folder is compressed in place once: its objects only, and again only what changed', async (t) => {
  mkdirSync(LOGS, { recursive: true })
  const cache = mkdtempSync(join(LOGS, 'compress-cache-objects-'))
  t.after(() => rmSync(cache, { recursive: true, force: true }))
  const write = (file: string, bytes: string) => {
    mkdirSync(dirname(join(cache, file)), { recursive: true })
    writeFileSync(join(cache, file), bytes)
  }
  const object = 'objects/0a1b.bin',
    sidecar = 'native/full/rayTracing.bin',
    ranged = 'native/full/distance-field.bin'
  write(object, 'page '.repeat(1000))
  write(sidecar, 'bvh '.repeat(1000))
  write(ranged, 'field '.repeat(1000))
  const copy = (file: string) => join(cache, `${file}.br`)

  assert.deepEqual(await compressCacheFolders([cache]), { written: 2, kept: 0 })
  for (const file of [object, sidecar])
    assert.deepEqual(
      brotliDecompressSync(readFileSync(copy(file))),
      readFileSync(join(cache, file)),
    )
  assert.equal(existsSync(copy(ranged)), false, 'a file the engine reads by ranges has no copy')
  assert.deepEqual(await uncompressed(cache), [])

  const written = statSync(copy(object)).mtimeMs
  assert.deepEqual(await compressCacheFolders([cache]), { written: 0, kept: 2 }, 'nothing again')
  assert.equal(statSync(copy(object)).mtimeMs, written, 'the copy is left as it was')

  // An object newer than its copy, and a copy cut short by an interrupted run.
  const later = new Date(Date.now() + 60_000)
  utimesSync(join(cache, object), later, later)
  write(`${sidecar}.br.partial`, 'cut')
  assert.deepEqual(await compressCacheFolders([cache]), { written: 1, kept: 1 })
  assert.equal(existsSync(join(cache, `${sidecar}.br.partial`)), false)
  assert.deepEqual(
    await compressCacheFolders([cache]),
    { written: 0, kept: 2 },
    "a copy takes its object's date, even one ahead of the clock",
  )

  // Copies written with other settings than the stamp's all go again.
  write('compressed-with.json', '{"quality":5}')
  assert.deepEqual(await compressCacheFolders([cache]), { written: 2, kept: 0 })
  rmSync(copy(sidecar))
  assert.deepEqual(await uncompressed(cache), [join(cache, sidecar)])
})
