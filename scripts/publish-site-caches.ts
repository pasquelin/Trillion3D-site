/**
 * The scene caches the site deploy serves, cooked on a machine with a GPU and published as the
 * assets of a prerelease of this repository named by their key (README, "Deploy"): the deploy's
 * runner has no GPU, and baking the HLOD atlases on its CPU outlasted the job.
 *
 * `pnpm run publish:caches` cooks every stale cache (`compileSiteCaches`), writes the brotli copy
 * of each cache object the deploy serves (`compressCacheFolder`), which the runner took longer than
 * its job to write, packs the cache folders the build reads (`cacheFolders`), copies included,
 * into one zstd tar cut in parts under GitHub's 2 GiB an asset,
 * uploads them to the release `site-caches-<key>`, and deletes every other one but the release
 * `origin/main` deploys.
 * `--key` prints the key, `--tag` the name of its release: what the deploy downloads.
 */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  unlinkSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { runChecked } from '#engine/scripts/check/run.ts'
import { git } from '#engine/scripts/git/git-paths.ts'
import { heavyStep } from '#engine/scripts/native/heavy-lock.ts'
import { COMPRESSION, compressCacheFolder, uncompressed } from './compress-cache-objects.ts'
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

/** The key of the caches of `scenes`: the sha256 of the engine pin (`trillion3d.commit`), of
 *  what each cache is compiled from (`sourcePrint`) and of how its objects' brotli copies are
 *  written (`COMPRESSION`). It changes when one does, and on no other machine than the cook's: the
 *  deploy computes it again to find their release. */
export function cachesKey(
  scenes: Record<string, CookedScene> = COOKED_SCENES,
  root = ROOT,
  compression: object = COMPRESSION,
): string {
  const prints = Object.keys(scenes)
    .sort()
    .map((name) => [name, sourcePrint(scenes[name], root)])
  const engine = manifestOf(root).trillion3d.commit
  return createHash('sha256')
    .update(JSON.stringify({ engine, scenes: prints, compression }))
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

/** Cooks the stale caches and writes their objects' brotli copies, then publishes them all under
 *  their key and deletes the other releases but `origin/main`'s (`cleanUp`); a failed cook or an
 *  object without its copy throws before anything is sent. A key already published is left as it
 *  is: its release holds the same caches. */
async function publish(): Promise<void> {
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
    cleanUp(tag, repo)
    return
  }
  const out = resolve(ROOT, '.worktrees/logs', 'site-caches')
  rmSync(out, { recursive: true, force: true })
  mkdirSync(out, { recursive: true })
  try {
    // The cook, the compression and the pack are heavy; the upload, network only, leaves the lock
    // to others.
    const parts = await heavyStep('publish:caches', async () => {
      compileSiteCaches(true)
      const stale = scenes.filter((scene) => isStale(scene))
      if (stale.length)
        throw new Error(`Caches still stale after the cook: ${cacheFolders(stale).join(', ')}.`)
      const folders = cacheFolders(scenes)
      for (const folder of folders) {
        const { written, kept } = await compressCacheFolder(resolve(ROOT, folder))
        console.log(`${folder}: ${written} cache objects compressed, ${kept} already were.`)
      }
      // The deploy serves each object's copy and writes none of them (`site.yml`).
      const missing = (await Promise.all(folders.map((f) => uncompressed(resolve(ROOT, f))))).flat()
      if (missing.length)
        throw new Error(`Cache objects without their brotli copy: ${missing.join(', ')}.`)
      return pack(folders, out)
    })
    // The part of them an interrupted upload left is sent again from nothing.
    if (state === 'draft') deleteRelease(tag, true, repo)
    upload(tag, commit, key, parts, repo)
  } finally {
    rmSync(out, { recursive: true, force: true })
  }
  cleanUp(tag, repo)
}

/** Publishes `parts` as the release `tag` of `key`, cooked by the engine at `commit`. */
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
}

interface Release {
  tagName: string
  isDraft: boolean
}

/** The releases of the caches to delete among `releases`: every draft, an upload cut short, and
 *  every published one but those of `kept`. Other releases (`scenes-orca-1`) are not the
 *  caches'. */
export const releasesToDelete = (
  releases: readonly Release[],
  kept: readonly (string | null)[],
): Release[] =>
  releases.filter(
    ({ tagName, isDraft }) =>
      tagName.startsWith(RELEASE_PREFIX) && (isDraft || !kept.includes(tagName)),
  )

/** The release `origin/main` deploys, as its own `--tag` names it: computed in a tree of that
 *  commit, removed after, with its pinned engine (this one linked when the pins are the same).
 *  Null when main does not publish its caches yet. */
function mainTag(): string | null {
  run('git', ['fetch', '--quiet', 'origin', 'main'])
  const script = 'scripts/publish-site-caches.ts'
  if (spawnSync('git', ['cat-file', '-e', `origin/main:${script}`], { cwd: ROOT }).status !== 0)
    return null
  const tree = resolve(ROOT, '.worktrees/logs', 'site-caches-main')
  rmSync(tree, { recursive: true, force: true })
  run('git', ['worktree', 'prune'])
  run('git', ['worktree', 'add', '--quiet', '--detach', tree, 'origin/main'])
  try {
    const env = { ...process.env }
    delete env.TRILLION3D_ENGINE
    if (manifestOf(tree).trillion3d.commit === manifestOf(ROOT).trillion3d.commit)
      env.TRILLION3D_ENGINE = realpathSync(ENGINE)
    runChecked('node', ['scripts/engine.ts'], { cwd: tree, env })
    return runChecked('node', [script, '--tag'], { cwd: tree, env }).trim()
  } finally {
    // The link to this engine goes first, so that removing the tree never reaches into it.
    const link = resolve(tree, '.engine')
    if (lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) unlinkSync(link)
    run('git', ['worktree', 'remove', '--force', tree])
  }
}

/** Deletes every release of the caches but `tag`, just published, and the one `origin/main`
 *  deploys; and every draft. When main's cannot be told, deletes nothing. */
function cleanUp(tag: string, repo: readonly string[]): void {
  let main: string | null
  try {
    main = mainTag()
  } catch (error) {
    const reason = (error as Error).message
    console.warn(`Kept every release: origin/main's could not be told (${reason}).`)
    return
  }
  const listed = runChecked('gh', [
    ...['release', 'list', '--limit', '1000', '--json', 'tagName,isDraft'],
    ...repo,
  ])
  for (const { tagName, isDraft } of releasesToDelete(JSON.parse(listed) as Release[], [tag, main]))
    deleteRelease(tagName, isDraft, repo)
  console.log(`Kept ${tag}${main && main !== tag ? ` and ${main}, origin/main's` : ''}.`)
}

if (import.meta.filename === process.argv[1]) {
  const [flag] = process.argv.slice(2)
  if (flag === '--key') console.log(cachesKey())
  else if (flag === '--tag') console.log(releaseTag(cachesKey()))
  else if (flag === undefined) await publish()
  else throw new Error(`Unknown option ${flag}: --key, --tag or none.`)
}
