/**
 * The Trillion3D engine the site is built against, at the commit `package.json` pins
 * (`trillion3d.commit`), checked out under `.engine/` (ignored by git). The site reads the engine
 * there and nowhere else: its sources import it as `#engine/<path>` (the `imports` field of
 * `package.json`), its scripts as `ENGINE`. Only what the site reads is fetched (`SPARSE`).
 *
 * With `TRILLION3D_ENGINE=<folder>` in the environment, `.engine` is a link to that local engine
 * checkout instead, to build the site against a tree being worked on; the variable stays set while
 * it is used, since every install reruns this script (`prepare`). Without it, the pinned commit
 * comes back.
 *
 * A pnpm git dependency cannot carry it: pnpm packs a git dependency by its `files` field, which
 * ships the built SDK and neither the sources the site bundles nor the compiler's crate.
 *
 *   pnpm run engine          the pinned commit (or the local override) under `.engine/`
 *   pnpm run build:native    the same, then the native compiler the scene caches are cooked with
 */
import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync, readlinkSync, symlinkSync } from 'node:fs'
import { rm } from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

/** The site's repository root. */
export const ROOT = resolve(import.meta.dirname, '..')

/** Where the engine is checked out, or linked. */
export const ENGINE = resolve(ROOT, '.engine')

/** The engine folders the site reads (cone mode also brings the files of their parent folders,
 *  the root's among them: the notices, `.gitmodules`). `packages`: the browser engine, its
 *  workers and WebAssembly, the maths, the public facade the API reference reads, the native
 *  compiler's crate; the physics library is a submodule, fetched after the checkout. `.cargo`: the compiler's build flags.
 *  `bench/kit`: the measurement contract the examples' kit reads, and the charts the site's charts
 *  section shows (`bench/kit/charts`). `scripts/release/installed-package`:
 *  the package fixture the Install page proof packs. `scripts/build`: the engine's lists of what
 *  its bundle holds beside the page's module, its workers and resources (`workers.ts`,
 *  `build-bundle.ts`, `built-resources.ts`), which the runtime build reads
 *  (`docs/build-runtime.ts`). The shared script folders the site's tools
 *  import instead of copying: `scripts/git` (the maintained files, git's paths), `scripts/native`
 *  (the heavy-step lock), `scripts/lint` (the maths' inline forms) and `scripts/check` (the French
 *  words). The engine's page harness the examples' proofs run a page with in Node
 *  (`tests/examples/page.ts`): the bench's document and its clock (`bench/core`, `bench/dawn/page`,
 *  `bench/dawn/capture`), the tests' mock GPU device (`tests/kit`); the capture's frames
 *  (`capture/frames.ts`) read one value from `bench/dawn/machine`, `settleDevice` (the device's
 *  answers, `deviceAnswers.ts`), and only types from it and from `bench/dawn/passes`. */
const SPARSE = [
  'packages',
  '.cargo',
  'bench/kit',
  'scripts/release/installed-package',
  'scripts/build',
  'scripts/git',
  'scripts/native',
  'scripts/lint',
  'scripts/check',
  'bench/core',
  'bench/dawn/page',
  'bench/dawn/capture',
  'bench/dawn/machine',
  'bench/dawn/passes',
  'tests/kit',
  // The shader runner's single-precision fixture reads the GPU tests' f32 vector maths.
  'tests/gpu/math',
]

/** The physics library, a submodule of the engine that the engine's own modules import. */
const PHYSICS = 'packages/physics-jolt-wasm'
/** The library's own submodule, which the native compiler links. */
const JOLT = 'JoltPhysics'

/** The repository and commit `package.json` pins. */
export function pinnedEngine(): { repository: string; commit: string } {
  const manifest = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8')) as {
    trillion3d: { repository: string; commit: string }
  }
  const { repository, commit } = manifest.trillion3d
  if (!/^[0-9a-f]{40}$/.test(commit)) throw new Error('trillion3d.commit is not a full SHA')
  return { repository, commit }
}

const git = (...args: string[]) =>
  execFileSync('git', ['-C', ENGINE, ...args], { encoding: 'utf8', stdio: 'pipe' }).trim()

const isLink = (path: string) => {
  try {
    return lstatSync(path).isSymbolicLink()
  } catch {
    return false
  }
}

/** Links `.engine` to the local checkout `folder`, unless it already is. */
async function linkEngine(folder: string) {
  const target = resolve(folder)
  if (!existsSync(resolve(target, 'packages/sdk-browser/src/index.ts')))
    throw new Error(`TRILLION3D_ENGINE=${folder} is no Trillion3D checkout`)
  if (isLink(ENGINE) && resolve(ROOT, readlinkSync(ENGINE)) === target) return
  await rm(ENGINE, { recursive: true, force: true })
  symlinkSync(target, ENGINE, 'dir')
}

/** Removes `folder` where it is no submodule: an engine from before the physics had its own repository
 *  leaves its built library there, and git clones no submodule over a folder that holds files. */
export async function dropPlainFolder(folder: string) {
  if (!existsSync(resolve(folder, '.git'))) await rm(folder, { recursive: true, force: true })
}

/** Checks out the pinned commit under `.engine/`, unless it is already there. */
async function checkoutPinned() {
  const { repository, commit } = pinnedEngine()
  if (isLink(ENGINE) || !existsSync(resolve(ENGINE, '.git')))
    await rm(ENGINE, { recursive: true, force: true })
  if (!existsSync(ENGINE)) {
    execFileSync('git', ['init', '--quiet', ENGINE])
    git('remote', 'add', 'origin', repository)
  }
  git('remote', 'set-url', 'origin', repository)
  // Set every time: a folder this script comes to read is fetched by the next run.
  git('sparse-checkout', 'set', '--cone', ...SPARSE)
  let head = ''
  try {
    head = git('rev-parse', 'HEAD')
  } catch {
    // A fresh folder has no commit yet.
  }
  if (head !== commit) {
    git('fetch', '--quiet', '--depth', '1', '--filter=blob:none', 'origin', commit)
    git('checkout', '--quiet', '--detach', '--force', 'FETCH_HEAD')
  }
  await dropPlainFolder(resolve(ENGINE, PHYSICS))
  // Not recursive: only the native compiler reads the library's own submodule, Jolt.
  git('submodule', 'update', '--init', '--force', '--depth', '1', '--quiet', PHYSICS)
}

/** The engine under `.engine/`: the local checkout `TRILLION3D_ENGINE` names, else the pinned
 *  commit. Returns what it is. */
export async function checkoutEngine(): Promise<string> {
  const local = process.env.TRILLION3D_ENGINE
  if (local) {
    await linkEngine(local)
    return `local checkout ${resolve(local)}`
  }
  await checkoutPinned()
  return pinnedEngine().commit
}

/** Whether the engine's commit holds `path` (a file or folder from its root), fetched or not: the
 *  sparse checkout holds every folder's listing, not every file. */
export function engineHas(path: string): boolean {
  try {
    git('cat-file', '-e', `HEAD:${path}`)
    return true
  } catch {
    return false
  }
}

/** Builds the native compiler in the engine's crate, from the engine's root so that its
 *  `.cargo/config.toml` applies; the pinned checkout first fetches the Jolt submodule it links. */
export function buildNativeCompiler() {
  if (!isLink(ENGINE))
    git('-C', PHYSICS, 'submodule', 'update', '--init', '--depth', '1', '--quiet', JOLT)
  const manifest = 'packages/asset-compiler-rust/Cargo.toml'
  execFileSync(
    'cargo',
    ['build', '--release', '--locked', '--all-features', '--manifest-path', manifest],
    { cwd: ENGINE, stdio: 'inherit' },
  )
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  console.log(`engine: ${await checkoutEngine()} in ${ENGINE}`)
  if (process.argv.includes('--native')) buildNativeCompiler()
}
