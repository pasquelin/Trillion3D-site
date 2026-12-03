import { execFileSync } from 'node:child_process'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { COMPRESSION } from './compress-cache-objects.ts'
import { cachesKey, releasesToDelete, releaseTag } from './publish-site-caches.ts'
import type { CookedScene } from './site-caches.ts'

const LOGS = resolve(import.meta.dirname, '../.worktrees/logs')

test('the caches key is stable, and moves with the engine pin and with any scene source or option', (t) => {
  mkdirSync(LOGS, { recursive: true })
  const root = mkdtempSync(join(LOGS, 'publish-site-caches-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const pin = (commit: string) =>
    writeFileSync(join(root, 'package.json'), JSON.stringify({ trillion3d: { commit } }))
  const source = (name: string, file: string, bytes: string) => {
    mkdirSync(join(root, 'scenes', name, 'source', 'textures'), { recursive: true })
    writeFileSync(join(root, 'scenes', name, 'source', file), bytes)
  }
  pin('a'.repeat(40))
  source('one', 'geometry.gltf', '{"asset":{}}')
  source('one', 'textures/wall.png', 'pixels')
  source('two', 'geometry.gltf', '{"asset":{"version":"2.0"}}')
  // The sources a clean checkout holds are those git tracks.
  execFileSync('git', ['init', '-q'], { cwd: root })
  execFileSync('git', ['add', 'scenes'], { cwd: root })
  const scene = (name: string): CookedScene => ({
    directory: `scenes/${name}`,
    source: 'source',
    simplification: 'qem-endpoints',
  })
  const scenes = { one: scene('one'), two: scene('two') }

  const key = cachesKey(scenes, root)
  assert.match(key, /^[0-9a-f]{64}$/)
  assert.equal(cachesKey(scenes, root), key, 'the same sources give the same key')
  assert.equal(releaseTag(key), `site-caches-${key.slice(0, 12)}`)

  source('one', '.DS_Store', 'Finder')
  source('one', 'textures/stray.png', 'left over')
  assert.equal(cachesKey(scenes, root), key, 'a file git does not track is not a source')

  pin('b'.repeat(40))
  assert.notEqual(cachesKey(scenes, root), key, 'another engine pin')
  pin('a'.repeat(40))
  assert.equal(cachesKey(scenes, root), key)

  source('one', 'textures/wall.png', 'pixelz')
  assert.notEqual(cachesKey(scenes, root), key, 'a source of the same name and size, other bytes')
  source('one', 'textures/wall.png', 'pixels')
  assert.equal(cachesKey(scenes, root), key)

  const coarse = { ...scenes, two: { ...scenes.two, simplification: 'none' as const } }
  assert.notEqual(cachesKey(coarse, root), key, 'another option')
  const download = { file: 'big.glb', sha256: 'c'.repeat(64) }
  const downloaded = { ...scenes, three: { ...scene('three'), download } }
  const other = {
    ...scenes,
    three: { ...scene('three'), download: { ...download, sha256: 'd'.repeat(64) } },
  }
  assert.notEqual(cachesKey(downloaded, root), cachesKey(other, root), 'another downloaded source')

  assert.equal(cachesKey(scenes, root, { ...COMPRESSION }), key, 'the brotli settings in use')
  const quality = { ...COMPRESSION, quality: COMPRESSION.quality - 1 }
  assert.notEqual(cachesKey(scenes, root, quality), key, 'another brotli quality')
  const files = { ...COMPRESSION, files: COMPRESSION.files.slice(1) }
  assert.notEqual(cachesKey(scenes, root, files), key, 'other files compressed')
})

test("the clean-up keeps the release just published and main's, and deletes every draft", () => {
  const published = (tagName: string) => ({ tagName, isDraft: false })
  const releases = [
    published('scenes-orca-1'),
    published('site-caches-new'),
    published('site-caches-main'),
    published('site-caches-old'),
    published('site-caches-branch'),
    { tagName: 'site-caches-cut', isDraft: true },
  ]
  const names = (kept: (string | null)[]) =>
    releasesToDelete(releases, kept).map(({ tagName }) => tagName)
  assert.deepEqual(names(['site-caches-new', 'site-caches-main']), [
    'site-caches-old',
    'site-caches-branch',
    'site-caches-cut',
  ])
  // Main's key is the one just published, or main publishes none yet.
  const all = ['site-caches-main', 'site-caches-old', 'site-caches-branch', 'site-caches-cut']
  assert.deepEqual(names(['site-caches-new', 'site-caches-new']), all)
  assert.deepEqual(names(['site-caches-new', null]), all)
})
