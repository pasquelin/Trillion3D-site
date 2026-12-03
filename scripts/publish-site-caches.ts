/**
 * The scene caches the site deploy serves, cooked on a machine with a GPU and published as the
 * assets of a prerelease of this repository named by their key (README, "Deploy"): the deploy's
 * runner has no GPU, and baking the HLOD atlases on its CPU outlasted the job.
 *
 * `pnpm run publish:caches` cooks every stale cache (`compileSiteCaches`), packs the cache folders
 * the build reads (`cacheFolders`) into one zstd tar cut in parts under GitHub's 2 GiB an asset,
 * uploads them to the release `site-caches-<key>`, and deletes every older one but the previous.
 * `--key` prints the key, `--tag` the name of its release: what the deploy downloads.
 */
import { spawnSync, type SpawnSyncOptions } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { heavyStep } from '#engine/scripts/native/heavy-lock.ts'
import { ROOT } from './engine.ts'
import {
  cacheFolders,
  COOKED_SCENES,
  compileSiteCaches,
  type CookedScene,
  isStale,
  placeLibrary,
  sourcePrint,
} from './site-caches.ts'

/** The releases of the published caches, each `RELEASE_PREFIX` and the start of its key. */
const RELEASE_PREFIX = 'site-caches-'
/** The parts of the archive, `<ARCHIVE>.aaa`, `.aab`…: their names sort in their order. */
const ARCHIVE = 'site-caches.tar.zst'
/** A part's size, under GitHub's 2 GiB a release asset. */
const PART_SIZE = '1900m'

interface Manifest {
  repository: { url: string }
  trillion3d: { commit: string }
}
const manifestOf = (root: string) =>
  JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as Manifest

/** The key of the caches of `scenes`: the sha256 of the engine pin (`trillion3d.commit`) and of
 *  what each cache is compiled from (`sourcePrint`). It changes when either does, and on no other
 *  machine than the cook's: the deploy computes it again to find their release. */
export function cachesKey(
  scenes: Record<string, CookedScene> = COOKED_SCENES,
  root = ROOT,
): string {
  const prints = Object.keys(scenes)
    .sort()
    .map((name) => [name, sourcePrint(scenes[name], root)])
  const engine = manifestOf(root).trillion3d.commit
  return createHash('sha256')
    .update(JSON.stringify({ engine, scenes: prints }))
    .digest('hex')
}

/** The release holding the caches of `key`. */
export const releaseTag = (key: string) => `${RELEASE_PREFIX}${key.slice(0, 12)}`

/** The key of the caches of this checkout, the model library placed in the sources first, as the
 *  cook and the build place it. */
function currentKey(): string {
  for (const scene of Object.values(COOKED_SCENES)) placeLibrary(scene)
  return cachesKey()
}

/** Runs `command`, its output shown; throws unless it succeeds. */
function run(command: string, args: readonly string[], options: SpawnSyncOptions = {}) {
  const result = spawnSync(command, args, { stdio: 'inherit', cwd: ROOT, ...options })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(`${command} ${args[0]} failed (status ${result.status}).`)
}

/** The output of `gh` with `args`, or null when it fails (a release missing). */
function gh(args: readonly string[]): string | null {
  const result = spawnSync('gh', args, { cwd: ROOT, encoding: 'utf8' })
  if (result.error) throw result.error
  return result.status === 0 ? result.stdout : null
}

/** Packs `folders`, under the root, into the parts of `ARCHIVE` in `out`: no macOS metadata nor
 *  extended attributes, which the runner's tar does not read. */
function pack(folders: readonly string[], out: string): string[] {
  run(
    'bash',
    [
      '-c',
      'set -euo pipefail; out=$1; shift; tar --no-xattrs -cf - "$@" | zstd -T0 -q | split -a 3 -b "$PART_SIZE" - "$out"',
      'pack',
      resolve(out, `${ARCHIVE}.`),
      ...folders,
    ],
    { env: { ...process.env, COPYFILE_DISABLE: '1', PART_SIZE } },
  )
  return readdirSync(out)
    .filter((name) => name.startsWith(`${ARCHIVE}.`))
    .sort()
    .map((name) => resolve(out, name))
}

/** Cooks the stale caches, then publishes them all under their key and deletes the older
 *  releases but the previous one; a failed cook throws before anything is sent. */
function publish(): void {
  for (const tool of ['gh', 'zstd'])
    if (spawnSync(tool, ['--version'], { stdio: 'ignore' }).status !== 0)
      throw new Error(`${tool} is required to publish the scene caches.`)
  const repository = /github\.com\/([^/]+\/[^/.]+)/.exec(manifestOf(ROOT).repository.url)?.[1]
  if (!repository) throw new Error('package.json names no GitHub repository.')
  const scenes = Object.values(COOKED_SCENES)
  // Uncommitted sources or options, which the commit pushed will not hold, give the deploy
  // another key.
  const directories = [...new Set(scenes.map(({ directory }) => directory))]
  const dirty = spawnSync(
    'git',
    ['status', '--porcelain', '--', 'package.json', 'scripts', ...directories],
    { cwd: ROOT, encoding: 'utf8' },
  ).stdout
  if (dirty.trim()) throw new Error(`Commit the scene sources and scripts first:\n${dirty}`)

  const out = resolve(ROOT, '.worktrees/logs', 'site-caches')
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  try {
    // The cook and the pack are heavy; the upload, network only, leaves the lock to others.
    const { key, parts } = heavyStep('publish:caches', () => {
      compileSiteCaches(true)
      const stale = scenes.filter((scene) => isStale(scene))
      if (stale.length)
        throw new Error(`Caches still stale after the cook: ${cacheFolders(stale).join(', ')}.`)
      const folders = cacheFolders(scenes)
      const missing = folders.filter((folder) => !existsSync(resolve(ROOT, folder)))
      if (missing.length) throw new Error(`Caches missing after the cook: ${missing.join(', ')}.`)
      return { key: currentKey(), parts: pack(folders, out) }
    })
    upload(repository, key, parts)
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

/** Publishes `parts` as the release of `key` in `repository`, then deletes every older release of
 *  the caches but the previous one, which a deploy of the commit before still reads. */
function upload(repository: string, key: string, parts: readonly string[]): void {
  const tag = releaseTag(key),
    repo = ['--repo', repository]
  console.log(`Scene caches key ${key}, release ${tag}, ${parts.length} parts.`)
  // Published again from nothing: a release of this key holds the same caches, or the part of them
  // an interrupted upload left.
  if (gh(['release', 'view', tag, ...repo]) !== null)
    run('gh', ['release', 'delete', tag, '--yes', '--cleanup-tag', ...repo])
  // A draft until every part is up: the deploy, which sees no draft, never reads half of it.
  const notes =
    `The scene caches of the site for the engine at ${manifestOf(ROOT).trillion3d.commit}, ` +
    `key ${key}. Written by \`pnpm run publish:caches\`, read by the site deploy.`
  run('gh', [
    'release',
    'create',
    tag,
    ...parts,
    '--draft',
    '--prerelease',
    '--latest=false',
    '--title',
    tag,
    '--notes',
    notes,
    ...repo,
  ])
  run('gh', ['release', 'edit', tag, '--draft=false', '--prerelease', '--latest=false', ...repo])

  const listed = gh(['release', 'list', '--limit', '1000', '--json', 'tagName,createdAt', ...repo])
  if (listed === null) throw new Error(`Published ${tag}, but the releases could not be listed.`)
  const [previous, ...older] = (JSON.parse(listed) as { tagName: string; createdAt: string }[])
    .filter(({ tagName }) => tagName.startsWith(RELEASE_PREFIX) && tagName !== tag)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  for (const { tagName } of older)
    run('gh', ['release', 'delete', tagName, '--yes', '--cleanup-tag', ...repo])
  console.log(`Published ${tag}; kept ${previous ? previous.tagName : 'no other release'}.`)
}

if (import.meta.filename === process.argv[1]) {
  const [flag] = process.argv.slice(2)
  if (flag === '--key') console.log(currentKey())
  else if (flag === '--tag') console.log(releaseTag(currentKey()))
  else if (flag === undefined) publish()
  else throw new Error(`Unknown option ${flag}: --key, --tag or none.`)
}
