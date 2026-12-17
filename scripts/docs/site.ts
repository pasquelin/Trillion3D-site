/**
 * The site: handwritten sources under `site/`, built against the pinned engine under `.engine/`
 * (`scripts/engine.ts`) into one tree under `dist/site/` that git ignores.
 * Every consumer — `build:docs`, `docs:serve`, the browser proofs, the site deployment — builds
 * the same tree from the same function; nothing under `site/` is a build product.
 */
import type { ChildProcess } from 'node:child_process'
import { subscribe, unsubscribe } from 'node:diagnostics_channel'
import { once } from 'node:events'
import { mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { basename, dirname, extname, relative, resolve } from 'node:path'
import { stop } from 'esbuild'
import { API_FILES, API_SOURCES, generateApiFiles } from '../generate-api-reference.ts'
import { ROOT } from '../engine.ts'
import { gitPathsSync } from '#engine/scripts/git/git-paths.ts'
import { cacheFolders, COOKED_SCENES, compileSiteCaches } from '../site-caches.ts'
import { MODEL_LIBRARY, PLACED_LIST } from './examples/library.ts'
import { writtenEntries } from '../../site/app/examples/list.ts'
import { copyChanged } from './copy-changed.ts'
import { callAfresh } from './fresh-worker.ts'
import { buildFlags } from './build-flags.ts'
import { FRAMED_MEASUREMENT_TAG, inHead, withMeasurement } from './measurement.ts'
import { buildPortal } from './build-portal.ts'
import { buildRuntime } from './build-runtime.ts'
import { buildStyles, STYLE_SOURCES } from './build-styles.ts'
import { PAGE_ENTRIES, redirect, writePages } from './pages.ts'

export const SITE_OUTPUT = resolve(ROOT, 'dist/site')

/** What the site serves as is: examples, assets, data, and the icon every page gets. */
const STATIC_ENTRIES = ['examples', 'assets', 'data', 'favicon.ico']
/** The pages the portal replaced, each moved to its address: an old link still lands on it. */
const REDIRECTS: Record<string, string> = { 'report.html': '/' }
/** What the build writes at the root beside the statics: the redirects, and the portal's pages
 *  with the crawler files (`pages.ts`). */
const ROOT_ENTRIES = [...Object.keys(REDIRECTS), ...PAGE_ENTRIES]
/** A search engine's rule for an example's own page: the example is indexed as part of the
 *  portal's page that frames it (`/<locale>/examples/<id>/`), never as a bare page of its own. */
const EXAMPLE_ROBOTS = '<meta name="robots" content="noindex, indexifembedded" />'
/** Source modules living beside the statics (the examples' kit) are not served. */
const SOURCE_EXTENSIONS = new Set(['.ts', '.tsx'])
/** The examples served from another source than their address (`RoadmapEntry.source`): the
 *  charts section's one page, written at each chart's address, never served under its own. */
const SERVED_COPIES = writtenEntries.flatMap(({ file, source }) =>
  source ? [{ file, source }] : [],
)

/** Removes from `folder` every entry `keep` does not name: the copy mirrors its sources. */
async function prune(folder: string, keep: readonly string[]) {
  for (const name of await readdir(folder))
    if (!keep.includes(name)) await rm(resolve(folder, name), { recursive: true, force: true })
}

/** Copies `source` into `target`, files only when missing or changed (`copyChanged`), sources,
 * the lists of placed library files (`PLACED_LIST`) and the `skipped` paths never; what the
 * sources do not have, the copy loses, except the `written` paths, which the caller writes after
 * and which a pruned folder keeps. A `published` copy gives every page the measurement tag of
 * a framed page: the statics' pages are the examples the portal frames. */
async function copyTree(
  source: string,
  target: string,
  published: boolean,
  skipped: ReadonlySet<string> = new Set(),
  written: ReadonlySet<string> = new Set(),
) {
  const entry = await stat(source)
  if (entry.isDirectory()) {
    await mkdir(target, { recursive: true })
    // The scene caches' brotli copies (`compress-cache-objects.ts`) only for the published tree:
    // the local servers compress on the fly and would read none of their gigabytes.
    const names = (await readdir(source)).filter(
      (name) =>
        name !== PLACED_LIST &&
        !skipped.has(resolve(source, name)) &&
        (published || !name.endsWith('.br')),
    )
    for (const name of names)
      await copyTree(resolve(source, name), resolve(target, name), published, skipped, written)
    const kept = [...written]
      .filter((path) => dirname(path) === target)
      .map((path) => basename(path))
    await prune(target, [...names, ...kept])
    return
  }
  if (SOURCE_EXTENSIONS.has(extname(source))) return
  /* A published page is written and not copied, every time: the measurement tag comes from this
     build and not from the page, so a page whose own source has not moved must still pick up a
     change made there. An unpublished one is copied as is; the size check of `copyChanged` tells
     it apart from a published copy left by an earlier build, which the tag makes longer. */
  if (published && extname(source) === '.html') {
    const page = withMeasurement(await readFile(source, 'utf8'), FRAMED_MEASUREMENT_TAG)
    await writeFile(target, inHead(page, EXAMPLE_ROBOTS))
    return
  }
  copyChanged(source, target)
}

/** One step of the build, with the paths under the root (files or folders) it reads and writes:
 *  the development server (`docs/dev.ts`) runs again only the steps a changed path is under. */
export interface SiteStep {
  name: string
  reads: readonly string[]
  /** Only the read files these name, when set. */
  files?: RegExp
  /** What it writes under the root, read by a later step. */
  writes?: readonly string[]
  /** Its folder of `out`, emptied first (no earlier chunk stays) and given to `run` as `out`. */
  folder?: string
  run: (root: string, out: string, published: boolean) => Promise<unknown> | void
}

const scenes = Object.values(COOKED_SCENES)

/** The engine's packages, under the root: what the API files and the runtime are built from. */
export const ENGINE_PACKAGES = '.engine/packages'
/** The engine's bench kit, under the root: the charts the runtime bundles for the charts section
 *  (`bench/kit/charts/`). */
export const ENGINE_KIT = '.engine/bench/kit'

/** Every step of `buildSite`, in its order: stale API files and caches first, then the build
 *  products (styles, engine runtime and portal in one folder, language flags), the statics last. */
export const SITE_STEPS: readonly SiteStep[] = [
  {
    name: 'api',
    reads: [ENGINE_PACKAGES, 'site'],
    files: API_SOURCES,
    writes: Object.values(API_FILES),
    run: () => generateApiFiles(),
  },
  {
    name: 'caches',
    // The model library too: its files are placed in the sources they serve (`LIBRARY_FILES`).
    reads: [...new Set(scenes.map(({ directory }) => `${directory}/source`)), MODEL_LIBRARY],
    writes: cacheFolders(scenes),
    run: () => compileSiteCaches(false),
  },
  {
    name: 'styles',
    reads: ['site/styles', ...STYLE_SOURCES],
    folder: 'css',
    run: (root, css) => buildStyles(root, { output: resolve(css, 'site.css') }),
  },
  {
    name: 'runtime',
    reads: [
      ENGINE_PACKAGES,
      ENGINE_KIT,
      ...['app', 'content', 'demos', 'examples', 'i18n'].map((name) => `site/${name}`),
      'site/assets/examples/thumbnails',
    ],
    folder: 'runtime',
    run: async (root, runtime) => {
      await buildRuntime(root, runtime)
      await buildPortal(root, runtime)
    },
  },
  // No reads: a new language's flag is drawn by the next start's first build.
  { name: 'flags', reads: [], folder: 'flags', run: (_, flags) => buildFlags(flags) },
  {
    name: 'statics',
    reads: STATIC_ENTRIES.map((name) => `site/${name}`),
    run: (root, out, published) => copyStatics(resolve(root, 'site'), out, published),
  },
  // Every page of the portal, in every language, from the portal's own sources.
  {
    name: 'pages',
    reads: [ENGINE_PACKAGES, 'site'],
    run: (_, out, published) => writePages(out, published),
  },
]

/** The folders of `out` the build products are written in. */
const BUILT_FOLDERS = SITE_STEPS.flatMap(({ folder }) => folder ?? [])

/** Writes the redirects of the pages the portal replaced. */
async function writeRedirects(out: string) {
  for (const [page, href] of Object.entries(REDIRECTS))
    await writeFile(resolve(out, page), redirect(href))
}

/** Copies the served statics of the site `source` tree into `out`, sources excluded, and writes
 * the redirects; `published`, with the audience measurement. The portal's pages are the next
 * step's, kept by the prune. */
async function copyStatics(source: string, out: string, published = false) {
  await mkdir(out, { recursive: true })
  const copied = new Set(SERVED_COPIES.map((page) => resolve(source, page.source)))
  const written = new Set(SERVED_COPIES.map((page) => resolve(out, page.file)))
  for (const name of STATIC_ENTRIES)
    await copyTree(resolve(source, name), resolve(out, name), published, copied, written)
  // Each copy once its folder is copied, which spares them from the prune.
  for (const page of SERVED_COPIES)
    await copyTree(resolve(source, page.source), resolve(out, page.file), published)
  await writeRedirects(out)
  await prune(out, [...STATIC_ENTRIES, ...ROOT_ENTRIES, ...BUILT_FOLDERS])
}

/** Builds the site from `root` into `out`, every step unless `steps` names some; only the
 * deployed build is `published`, and carries the audience measurement (`measurement.ts`). */
export async function buildSite(
  root = ROOT,
  out = SITE_OUTPUT,
  published = false,
  steps = SITE_STEPS,
) {
  for (const { folder, run } of steps) {
    const target = folder ? resolve(out, folder) : out
    if (folder) await rm(target, { recursive: true, force: true })
    await run(root, target, published)
  }
}

/** `buildSite` of the steps `names` names, in the build's order (`SITE_STEPS`). A name the
 *  build's code no longer has (a step renamed while `docs:dev` runs) fails the build rather than
 *  build nothing. esbuild's service is stopped, and its process waited for, before the worker
 *  closes: only the worker that started it can collect it, and `stop` does not wait — left to a
 *  closed worker, each rebuild would leave one process behind for as long as `docs:dev` runs.
 *
 *  @public Called by its name, in the worker of `buildSiteAfresh`. */
export async function buildSteps(root: string, out: string, published: boolean, names: string[]) {
  const missing = names.filter((name) => !SITE_STEPS.some((step) => step.name === name))
  if (missing.length)
    throw new Error(`no step ${missing.join(', ')} in the build's code now: restart docs:dev`)
  const started = new Set<ChildProcess>()
  // Named once spawned: the channel tells of a process before its file is set.
  const note = ({ process: child }: { process: ChildProcess }) => void started.add(child)
  subscribe('child_process', note as (message: unknown) => void)
  try {
    await buildSite(
      root,
      out,
      published,
      SITE_STEPS.filter(({ name }) => names.includes(name)),
    )
  } finally {
    unsubscribe('child_process', note as (message: unknown) => void)
    // esbuild lets its process go from the event loop (`unref`): held again, its exit is heard.
    const exits = [...started]
      .filter(
        (child) =>
          child.spawnfile.includes('esbuild') &&
          child.exitCode === null &&
          child.signalCode === null,
      )
      .map((child) => (child.ref(), once(child, 'exit')))
    await stop()
    await Promise.all(exits)
  }
}

/** `buildSite` in a worker of its own, closed with it (`freshWorker`): every module of the build,
 *  `site/`'s sources and `scripts/`' own, read as it is now and none kept after. A long-lived
 *  builder (`docs:dev`) builds with it. */
export async function buildSiteAfresh(
  root = ROOT,
  out = SITE_OUTPUT,
  published = false,
  steps = SITE_STEPS,
) {
  await callAfresh(
    new URL(import.meta.url),
    'buildSteps',
    root,
    out,
    published,
    steps.map(({ name }) => name),
  )
}

/** The files of the built site git tracks: always none, since CI builds it from the sources. */
export function trackedOutput(root = ROOT, out = SITE_OUTPUT) {
  return gitPathsSync(['ls-files', '-z', '--', relative(root, out)], root)
}
