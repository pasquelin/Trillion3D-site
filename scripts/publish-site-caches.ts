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
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { runChecked } from '#engine/scripts/check/run.ts'
import { git } from '#engine/scripts/git/git-paths.ts'
import { heavyStep } from '#engine/scripts/native/heavy-lock.ts'
import { ENGINE, ROOT } from './engine.ts'
import {
  cacheFolders,
  COOKED_SCENES,
  compileSiteCaches,
  type CookedScene,
  isStale,
  sourcePrint,
} from './site-caches.ts'
import { MODEL_LIBRARY } from './docs/examples/library.ts'
import { requireNativeCompiler } from './native-compiler.ts'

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

/** Runs `command`, its output shown; throws unless it succeeds. */
const run = (command: string, args: readonly string[], env?: NodeJS.ProcessEnv) =>
  runChecked(command, args, { cwd: ROOT, stdio: 'inherit', env })

/** Packs `folders`, under the root, into the parts of `ARCHIVE` in `out`, with macOS's bsdtar: no
 *  AppleDouble `._` files, extended attributes, ACLs nor file flags, which the runner's GNU tar
 *  would extract as files or warn about. */
function pack(folders: readonly string[], out: string): string[] {
  run(
    'bash',
    [
      '-c',
      'set -euo pipefail; out=$1; shift; bsdtar --no-mac-metadata --no-xattrs --no-acls --no-fflags -cf - "$@" | zstd -T0 -q | split -a 3 -b "$PART_SIZE" - "$out"',
      'pack',
      resolve(out, `${ARCHIVE}.`),
      ...folders,
    ],
    { ...process.env, PART_SIZE },
  )
  return readdirSync(out)
    .filter((name) => name.startsWith(`${ARCHIVE}.`))
    .sort()
    .map((name) => resolve(out, name))
}

/** The state of the release `tag` in `repository`: missing, a draft (an upload cut short, which
 *  has no git tag yet) or published, every part up. */
function releaseState(tag: string, repo: readonly string[]): 'missing' | 'draft' | 'published' {
  const view = spawnSync('gh', ['release', 'view', tag, '--json', 'isDraft', ...repo], {
    encoding: 'utf8',
  })
  if (view.status === 0)
    return (JSON.parse(view.stdout) as { isDraft: boolean }).isDraft ? 'draft' : 'published'
  if (/release not found/i.test(view.stderr ?? '')) return 'missing'
  throw new Error(`gh release view ${tag} failed:\n${view.stderr ?? ''}`)
}

/** Deletes the release `tag`, and its git tag unless it is a draft, which has none. */
const deleteRelease = (tag: string, draft: boolean, repo: readonly string[]) =>
  run('gh', ['release', 'delete', tag, '--yes', ...(draft ? [] : ['--cleanup-tag']), ...repo])

/** Cooks the stale caches, then publishes them all under their key and deletes the older
 *  releases but the previous one; a failed cook throws before anything is sent. A key already
 *  published is left as it is: its release holds the same caches. */
function publish(): void {
  for (const tool of ['gh', 'zstd', 'bsdtar'])
    if (spawnSync(tool, ['--version'], { stdio: 'ignore' }).status !== 0)
      throw new Error(`${tool} is required to publish the scene caches.`)
  // Without the compiler a cache cooked by the engine of another pin looks fresh, its stamp read
  // without the compiler's hash (`isStale`), and would be published under this pin's key.
  requireNativeCompiler()
  const manifest = manifestOf(ROOT),
    commit = manifest.trillion3d.commit
  // The key names the pin; the cook runs whatever `.engine/` holds, a linked checkout included.
  const engine = git(ENGINE, 'rev-parse', 'HEAD')
  if (engine !== commit || git(ENGINE, 'status', '--porcelain', '--untracked-files=no'))
    throw new Error(`.engine/ is not the pinned engine ${commit} unchanged (it is at ${engine}).`)
  const repository = /github\.com\/([^/]+\/[^/.]+)/.exec(manifest.repository.url)?.[1]
  if (!repository) throw new Error('package.json names no GitHub repository.')
  const scenes = Object.values(COOKED_SCENES)
  // Uncommitted sources or options, which the commit pushed will not hold, give the deploy
  // another key.
  const directories = [...new Set(scenes.map(({ directory }) => directory))]
  const dirty = git(
    ...[ROOT, 'status', '--porcelain', '--', 'package.json', 'scripts', MODEL_LIBRARY],
    ...directories,
  )
  if (dirty) throw new Error(`Commit the scene sources and scripts first:\n${dirty}`)

  const key = cachesKey(),
    tag = releaseTag(key),
    repo = ['--repo', repository]
  const state = releaseState(tag, repo)
  if (state === 'published') {
    console.log(`${tag} is published already. To publish it again: gh release delete ${tag}`)
    return
  }
  const out = resolve(ROOT, '.worktrees/logs', 'site-caches')
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  try {
    // The cook and the pack are heavy; the upload, network only, leaves the lock to others.
    const parts = heavyStep('publish:caches', () => {
      compileSiteCaches(true)
      const stale = scenes.filter((scene) => isStale(scene))
      if (stale.length)
        throw new Error(`Caches still stale after the cook: ${cacheFolders(stale).join(', ')}.`)
      return pack(cacheFolders(scenes), out)
    })
    // The part of them an interrupted upload left is sent again from nothing.
    if (state === 'draft') deleteRelease(tag, true, repo)
    upload(tag, commit, key, parts, repo)
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
}

/** Publishes `parts` as the release `tag` of `key`, cooked by the engine at `commit`, then deletes
 *  every older release of the caches but the previous one, which a deploy of the commit before
 *  still reads, and every draft an interrupted upload left. */
function upload(
  tag: string,
  commit: string,
  key: string,
  parts: readonly string[],
  repo: readonly string[],
): void {
  console.log(`Scene caches key ${key}, release ${tag}, ${parts.length} parts.`)
  // A draft until every part is up: the deploy, which sees no draft, never reads half of it.
  const notes =
    `The scene caches of the site for the engine at ${commit}, ` +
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
  run('gh', ['release', 'edit', tag, '--draft=false', ...repo])

  const listed = runChecked('gh', [
    ...['release', 'list', '--limit', '1000', '--json', 'tagName,createdAt,isDraft'],
    ...repo,
  ])
  const releases = (
    JSON.parse(listed) as { tagName: string; createdAt: string; isDraft: boolean }[]
  ).filter(({ tagName }) => tagName.startsWith(RELEASE_PREFIX) && tagName !== tag)
  const [previous, ...older] = releases
    .filter(({ isDraft }) => !isDraft)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  for (const { tagName } of older) deleteRelease(tagName, false, repo)
  for (const { tagName } of releases.filter(({ isDraft }) => isDraft))
    deleteRelease(tagName, true, repo)
  console.log(`Published ${tag}; kept ${previous ? previous.tagName : 'no other release'}.`)
}

if (import.meta.filename === process.argv[1]) {
  const [flag] = process.argv.slice(2)
  if (flag === '--key') console.log(cachesKey())
  else if (flag === '--tag') console.log(releaseTag(cachesKey()))
  else if (flag === undefined) publish()
  else throw new Error(`Unknown option ${flag}: --key, --tag or none.`)
}
