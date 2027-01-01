/** The scene caches git never tracks, compiled from their committed sources by the native
 *  compiler of the pinned engine (`pnpm run build:native`), on demand (`pnpm run compile:caches`)
 *  and before their readers. */
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  closeSync,
  existsSync,
  mkdirSync,
  openSync,
  readdirSync,
  readFileSync,
  readSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { basename, resolve, sep } from 'node:path'
import { firstNewer } from '#engine/packages/sdk-node/src/compiler/freshness.mts'
import { resolveHlod } from '#engine/packages/sdk-core/src/contracts/hlodOptions.ts'
import { materialJob } from '#engine/packages/sdk-core/src/contracts/materialOptions.ts'
import { hairGroupsJob } from '#engine/packages/sdk-core/src/contracts/hairGroupsOptions.ts'
import { lightmapBakeJob } from '#engine/packages/sdk-core/src/contracts/lightmapBakeOptions.ts'
import { partitionJobFields } from '#engine/packages/sdk-core/src/contracts/partitionOptions.ts'
import { COASTAL_CITY_HLOD, COASTAL_CITY_PARTITION } from './docs/examples/coastal-city.ts'
import { DISTRICT_HLOD } from './docs/examples/district.ts'
import { HAMLETS_HLOD } from './docs/examples/hamlets.ts'
import { ISLAND_HLOD, ISLAND_PARTITION } from './docs/examples/island-world.ts'
import { ROOM_BAKE, ROOM_BAKE_COARSE } from './docs/examples/room-lit-in-advance.ts'
import { CROP_GROUPS } from './docs/examples/hair-strands.ts'
import { SPARKS_MATERIALS, SPARKS_RESPONSIVE } from './docs/examples/sparks.ts'
import { libraryFilesOf, MODEL_LIBRARY, placeLibraryFiles } from './docs/examples/library.ts'
import { modelScenes } from './docs/examples/models.ts'
import { ROOT } from './engine.ts'
import { heavyStep } from '#engine/scripts/native/heavy-lock.ts'
import { gitPathsSync } from '#engine/scripts/git/git-paths.ts'
import {
  compileFullCache,
  type FullCompile,
  nativeCompiler,
  requireNativeCompiler,
  TRIANGLE_BUDGET,
} from './native-compiler.ts'

/** A source too heavy for git: one file of the release `DOWNLOADS_RELEASE`, fetched into
 *  `.scenes/` before its cook and refused unless its bytes hash to `sha256`. */
export interface Download {
  file: string
  sha256: string
}

/** A scene folder, relative to the root, holding `source` and the `cache` compiled from it; a
 *  `download` scene's source is that file instead, and its folder holds only the cache. */
export interface CookedScene extends Pick<
  FullCompile,
  | 'source'
  | 'cache'
  | 'simplification'
  | 'hlod'
  | 'temporalAntialiasing'
  | 'responsive'
  | 'materials'
  | 'lightmapBake'
  | 'hairGroups'
  | 'partition'
  | 'stdio'
  | 'threads'
  | 'ramMb'
> {
  directory: string
  download?: Download
}

/** The release of this repository whose assets are the downloaded sources. */
const DOWNLOADS_RELEASE =
  'https://github.com/pasquelin/Trillion3D-site/releases/download/scenes-orca-1/'

/** Where the downloaded sources are kept, git-ignored: outside `site/`, so never served. */
export const downloadPath = ({ file }: Download, root = ROOT) => resolve(root, '.scenes', file)

/** The folder of `scene`'s cache, relative to its directory: `cache` unless it names another. */
export const cacheOf = ({ cache = 'cache' }: CookedScene) => cache

const example = (name: string): CookedScene => ({
  directory: `site/assets/examples/${name}`,
  source: 'source',
  simplification: 'qem-endpoints',
  stdio: ['ignore', 'ignore', 'inherit'],
})

/** An NVIDIA ORCA scene (`CREDITS.md`), from its glTF conversion of the release: millions of
 *  triangles admitted in 8 GB on 4 threads. */
const orca = (name: string, download: Download): CookedScene => ({
  ...example(name),
  source: `../../../../.scenes/${download.file}`,
  download,
  threads: 4,
  ramMb: 8192,
})

/** The examples whose source is committed as is, written by no script. */
const COMMITTED_SOURCES = [
  'hall',
  'animated-morph-cube',
  'compressed-mesh-input',
  'light-that-bounces',
]

/** Every cooked scene: the examples (`modelScenes` and `COMMITTED_SOURCES`), the terrain tiles'
 *  exact cook beside their simplified one, and the gallery's. */
export const COOKED_SCENES: Record<string, CookedScene> = {
  ...Object.fromEntries(
    [...Object.keys(modelScenes), ...COMMITTED_SOURCES].map((name) => [name, example(name)]),
  ),
  // The district's HLOD is written in its example's code (`DISTRICT_HLOD`).
  'long-district': { ...example('long-district'), hlod: DISTRICT_HLOD },
  // The sparks' responsive materials are named in their example's code (`sparks.ts`).
  'particles-responsive': {
    ...example('particles-responsive'),
    responsive: SPARKS_RESPONSIVE,
    materials: SPARKS_MATERIALS,
  },
  // The settings of the three groups of hairs are written beside their file's code (`CROP_GROUPS`).
  'hair-in-groups': { ...example('hair-in-groups'), hairGroups: CROP_GROUPS },
  // The room's baked light volume is baked by the compiler as its example's code names it
  // (`ROOM_BAKE`).
  'a-room-lit-in-advance': { ...example('a-room-lit-in-advance'), lightmapBake: ROOM_BAKE },
  // The same room baked coarse, into a cache of its own beside the fine one
  // (`ROOM_BAKE_COARSE`): the page opens one or the other.
  'a-room-lit-in-advance-coarse': {
    ...example('a-room-lit-in-advance'),
    cache: 'cache-coarse',
    lightmapBake: ROOM_BAKE_COARSE,
  },
  // The hamlets' three chains of HLOD layers are written in their example's code
  // (`HAMLETS_HLOD`).
  'hlod-layers': { ...example('hlod-layers'), hlod: HAMLETS_HLOD },
  // The horse and the crane, each cooked alone: a compile fits one skeleton's ragdoll.
  animals: { ...example('animals'), source: 'source/horse.gltf', cache: 'cache-horse' },
  'animals-crane': { ...example('animals'), source: 'source/crane.gltf', cache: 'cache-crane' },
  // The island's world file is cut into the grids and built into the HLOD its writer names
  // (`island-world.ts`).
  'a-world-from-a-world-file': {
    ...example('a-world-from-a-world-file'),
    hlod: ISLAND_HLOD,
    partition: ISLAND_PARTITION,
    threads: 4,
  },
  // The city's world file is cut into the grids and built into the HLOD its writer names
  // (`coastal-city.ts`).
  'coastal-city': {
    ...example('coastal-city'),
    hlod: COASTAL_CITY_HLOD,
    partition: COASTAL_CITY_PARTITION,
    threads: 4,
  },
  'terrain-tiles-none': {
    ...example('terrain-tiles'),
    cache: 'cache-none',
    simplification: 'none',
  },
  'emerald-square': orca('emerald-square', {
    file: 'emerald-day.glb',
    sha256: '06866a47db0a96ae53024fbfb0ebfb8309165083f69243e5131d3ba1734bddb5',
  }),
  // The Bistro takes the district's HLOD: without it the `HLOD` view of its walk shows no cell. Emerald
  // Square has none yet: a merged cell of its gives a ray tracing tree deeper than the walk's stack
  // (`RAY_TRACING_TREE_TOO_DEEP`), a compiler fault to mend before it gets one.
  bistro: {
    ...orca('bistro', {
      file: 'bistro-exterior-uv.glb',
      sha256: '296f71e62f9de576d2ba1b93cdb2b4efea589cbc773e9084e2f4253829edaf8d',
    }),
    hlod: DISTRICT_HLOD,
  },
  observatory: {
    directory: 'site/assets/gallery/signature-architecture',
    source: 'source/geometry.gltf',
    simplification: 'qem-endpoints',
  },
}

/** The folder of every cache of `scenes`, under the root: what the build reads
 *  (`scripts/docs/site.ts`) and the published caches hold (`publish-site-caches.ts`). */
export const cacheFolders = (scenes = Object.values(COOKED_SCENES)) =>
  scenes.map((scene) => `${scene.directory}/${cacheOf(scene)}`)

/** The source folder of `scene`, absolute. */
export const sourceOf = ({ directory }: CookedScene, root = ROOT) =>
  resolve(root, directory, 'source')

/** Places in the source folder of `scene` the model library's files it serves (`LIBRARY_FILES`),
 *  listed in the scene's git ignore file: before its stamp, its freshness or its cook reads the
 *  folder. */
const placeLibrary = (scene: CookedScene) =>
  placeLibraryFiles(basename(scene.directory), sourceOf(scene), resolve(ROOT, MODEL_LIBRARY))

/** The cooked scene whose cache holds `manifest`, a path under `site/`; none for another file. */
export const sceneOfManifest = (manifest: string): CookedScene | undefined =>
  Object.values(COOKED_SCENES).find((cooked) =>
    `site/${manifest}`.startsWith(`${cooked.directory}/${cacheOf(cooked)}/`),
  )

/** Whether `manifest`, under `site/`, is in the cache of a scene `compile:caches` cooks, and exists
 *  once that cache is compiled: a checkout without the compiler (a documentation-only run) has
 *  none. */
export function isCookedManifest(manifest: string, root = ROOT): boolean {
  const path = `site/${manifest}`
  const scene = sceneOfManifest(manifest)
  if (!scene) return false
  return (
    !existsSync(resolve(root, scene.directory, cacheOf(scene))) || existsSync(resolve(root, path))
  )
}

/** Written beside a compiled cache: the options it was compiled with and the source files it
 *  read, so a file removed or renamed since, which no timestamp shows, makes it stale. */
const stampPath = (scene: CookedScene, root = ROOT) =>
  resolve(root, scene.directory, cacheOf(scene), 'compiled-with.json')
/** The fields of the stamp of `scene` but the compiler's hash, `files` naming its sources. */
const stampFields = (scene: CookedScene, files: readonly string[]) => {
  const { source, simplification = 'none', hlod } = scene
  const { temporalAntialiasing, responsive, materials, lightmapBake, hairGroups } = scene
  // The HLOD as the compiler reads it, absent for a scene naming none: its stamp is unchanged.
  const wire = hlod === undefined ? undefined : resolveHlod(hlod)
  // The temporal anti-aliasing options likewise, each absent for a scene naming none.
  const named = materialJob.fields({ temporalAntialiasing, responsive, materials })
  // The lightmap's bake as the compiler reads it, absent for a scene naming none.
  const baked = lightmapBakeJob.fields({ lightmapBake })
  // The groups of hairs' settings likewise.
  const groups = hairGroupsJob.fields({ hairGroups })
  // The partition's grids likewise, absent for a scene naming none.
  const grids = partitionJobFields(scene.partition ?? {})
  return {
    source,
    simplification,
    budget: TRIANGLE_BUDGET,
    files,
    hlod: wire,
    ...named,
    ...baked,
    ...groups,
    ...grids,
  }
}
/** Hidden files (`.DS_Store`) are left out, as the model library leaves them: a Finder's on the
 *  cook's Mac would make a downloaded cache stale in the deploy's checkout. */
const stampOf = (scene: CookedScene, root = ROOT) => {
  const files = scene.download
    ? [scene.download.sha256]
    : readdirSync(sourceOf(scene, root), { recursive: true })
        .map(String)
        .filter((path) => !path.split(sep).some((name) => name.startsWith('.')))
        .sort()
  return JSON.stringify({ ...stampFields(scene, files), implementation: compilerIdentity() })
}

/** What the cache of `scene` is compiled from, the same on every machine: its stamp without the
 *  compiler's hash, each source file named with the sha256 of its bytes; a downloaded source by its
 *  declared sha256. The source files are those a clean checkout holds once the library is placed:
 *  the ones git tracks in the source folder and the model library's it serves (`LIBRARY_FILES`),
 *  read in the library, so neither a file git ignores nor the placing itself moves it. The key of
 *  the published caches hashes it (`publish-site-caches.ts`). */
export function sourcePrint(scene: CookedScene, root = ROOT): string {
  if (scene.download) return JSON.stringify(stampFields(scene, [scene.download.sha256]))
  // Asked from the root: a source folder only the library fills is not there before its placing.
  const folder = `${scene.directory}/source/`,
    library = resolve(root, MODEL_LIBRARY)
  const files = new Map(
    gitPathsSync(['ls-files', '-z', '--', folder], root).map((path) => [
      path.slice(folder.length),
      resolve(root, path),
    ]),
  )
  for (const [path, file] of Object.entries(libraryFilesOf(basename(scene.directory), library)))
    files.set(path, resolve(library, file))
  const named = [...files.keys()].sort().map((path) => `${path} ${sha256Of(files.get(path)!)}`)
  return JSON.stringify(stampFields(scene, named))
}

/** The sha256 of the file at `path`, read a chunk at a time: a source may pass a gigabyte. */
export function sha256Of(path: string): string {
  const hash = createHash('sha256'),
    chunk = Buffer.alloc(1 << 22),
    file = openSync(path, 'r')
  try {
    for (let read; (read = readSync(file, chunk)) > 0;) hash.update(chunk.subarray(0, read))
  } finally {
    closeSync(file)
  }
  return hash.digest('hex')
}

/** Puts `download` under `.scenes/`, fetched from the release unless a file of its hash is there;
 *  a download of other bytes is removed and refused. */
export function fetchDownload(download: Download, root = ROOT, release = DOWNLOADS_RELEASE): void {
  const path = downloadPath(download, root)
  if (existsSync(path) && sha256Of(path) === download.sha256) return
  mkdirSync(resolve(path, '..'), { recursive: true })
  const partial = `${path}.part`
  const fetched = spawnSync(
    'curl',
    ['-fsSL', '--retry', '3', '-o', partial, `${release}${download.file}`],
    { stdio: 'inherit' },
  )
  if (fetched.error) throw fetched.error
  const hash = fetched.status === 0 ? sha256Of(partial) : null
  if (hash !== download.sha256) {
    rmSync(partial, { force: true })
    throw new Error(
      `${download.file}: ${hash ? `sha256 ${hash}, not ${download.sha256}` : 'download failed'}.`,
    )
  }
  renameSync(partial, path)
}

/** The compiler's implementation hash (`--version`): a cache keeps it in its stamp, so a compiler
 *  built again from the same sources, a newer file with the same hash, leaves every cache fresh.
 *  Null where there is no compiler to ask, or one older than its sources (`COMPILER_STALE`), which
 *  a cook refuses: every cache is stale then. Asked once a process. */
let identity: { hash: string | null } | undefined
function compilerIdentity(): string | null {
  if (identity) return identity.hash
  let hash: string | null = null
  try {
    const compiler = nativeCompiler()
    const run = spawnSync(compiler, ['--version'], { encoding: 'utf8', timeout: 30_000 })
    if (run.status === 0)
      hash = (JSON.parse(run.stdout) as { implementationHash?: string }).implementationHash ?? null
  } catch {
    hash = null
  }
  identity = { hash }
  return hash
}

/** Compiles the cache of `scene` again, from nothing, and stamps it. */
export function compileCache(scene: CookedScene): void {
  const { directory, download, ...compile } = scene
  if (download) fetchDownload(download)
  const cwd = resolve(ROOT, directory),
    cache = cacheOf(scene)
  placeLibrary(scene)
  rmSync(resolve(cwd, cache), { recursive: true, force: true })
  // A downloaded scene's folder holds only its cache, so nothing in git makes it.
  mkdirSync(cwd, { recursive: true })
  compileFullCache({ cwd, ...compile, cache })
  rmSync(resolve(cwd, cache, 'native/.lock'), { force: true })
  writeFileSync(stampPath(scene), stampOf(scene))
}

/** A stamp without the compiler's hash: what a checkout with no compiler compares. */
const withoutImplementation = (stamp: string) => {
  const { implementation: _, ...rest } = JSON.parse(stamp) as Record<string, unknown>
  return JSON.stringify(rest)
}

/** Whether the cache of `scene` is missing, compiled with other options or by another
 *  implementation of the compiler, or older than a file of its source. A checkout with no compiler
 *  (a documentation-only run) cannot tell the implementation, and compares the rest. */
export function isStale(scene: CookedScene, root = ROOT): boolean {
  const stamp = stampPath(scene, root)
  if (!existsSync(stamp)) return true
  const recorded = readFileSync(stamp, 'utf8'),
    current = stampOf(scene, root)
  if (recorded !== current) {
    if (existsSync(nativeCompiler())) return true
    if (withoutImplementation(recorded) !== withoutImplementation(current)) return true
  }
  const since = statSync(stamp).mtimeMs
  return !scene.download && firstNewer(sourceOf(scene, root), since) !== null
}

/** Compiles every stale cache of `scenes`. Without a compiler, a `required` run throws; another
 *  names what it left and goes on, for a caller that may read none of them. */
export function compileSiteCaches(required = true, scenes = Object.values(COOKED_SCENES)): void {
  for (const scene of scenes) placeLibrary(scene)
  const stale = scenes.filter((scene) => isStale(scene, ROOT))
  if (!stale.length) return
  try {
    requireNativeCompiler()
  } catch (error) {
    if (required) throw error
    console.warn(
      `Scene caches not compiled (${(error as Error).message}): ${cacheFolders(stale).join(', ')}.`,
    )
    return
  }
  // Only a real compilation is a heavy step: a fresh check never waits for another worktree's.
  heavyStep('compile:caches', () => {
    for (const scene of stale) compileCache(scene)
  })
}

if (import.meta.filename === process.argv[1]) compileSiteCaches()
