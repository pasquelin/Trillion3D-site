/**
 * Pre-compresses scene-cache objects in brotli beside their originals, `<object>.br`: in each cache
 * folder on the Mac after its cook, published with the caches (`publish-site-caches.ts`), and in a
 * built site whatever is not compressed yet (`site.yml`), which then refuses a downloaded cache
 * object that came without its copy.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { readdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { promisify } from 'node:util'
import { brotliCompress, constants } from 'node:zlib'
import { ROOT } from './engine.ts'
import { cacheFolders } from './site-caches.ts'

/** A content-addressed object of a scene cache, geometry pages among them: binary, yet 11 to 24 %
 *  lighter in brotli. */
const OBJECT = /[\\/]objects[\\/][^\\/]+\.bin$/
/** The sidecars beside a scene cache's manifest that the engine reads whole — the ray tracing
 *  structures, the manifest pages' columns, the texture previews' pixels, the mesh imprints —: a
 *  quarter of their bytes or less in brotli (sponza 6.85 MB to 1.76). Never the distance fields
 *  or the source, which the engine reads by ranges. */
const WHOLE_SIDECAR =
  /[\\/](?:rayTracing|meshImprints|(?:manifest-page|preview-pixels)-[0-9a-f]{64})\.bin$/

/** A scene cache's file sent in brotli: an object (`OBJECT`) or a sidecar read whole
 *  (`WHOLE_SIDECAR`). The one rule the docs server (`docs/serve.ts`) and the deploy share. */
export const isCacheObject = (file: string) => OBJECT.test(file) || WHOLE_SIDECAR.test(file)

/** How the brotli copies are written: the quality and the files it applies to. The published
 *  caches' key holds it (`cachesKey`), and each compressed cache folder its stamp: a change of it
 *  compresses and publishes them anew. */
export const COMPRESSION = {
  quality: constants.BROTLI_MAX_QUALITY,
  files: [OBJECT.source, WHOLE_SIDECAR.source],
}

/** The stamp of a compressed cache folder: the `COMPRESSION` its copies were written with. */
const STAMP = 'compressed-with.json'
/** The suffix of a copy being written, renamed to `.br` once whole. */
const PARTIAL = '.br.partial'

const compress = promisify(brotliCompress)

/** Whether `<file>.br` is there and, when `newer`, not older than `file`. */
function hasCopy(file: string, newer: boolean): boolean {
  const copy = statSync(`${file}.br`, { throwIfNoEntry: false })
  return !!copy && (!newer || copy.mtimeMs >= statSync(file).mtimeMs)
}

/** The cache objects under `root`, absolute, and the copies an interrupted run left half
 *  written. */
async function listed(root: string) {
  const files = (await readdir(root, { recursive: true })).map((file) => resolve(root, file))
  return { objects: files.filter(isCacheObject), partial: files.filter((f) => f.endsWith(PARTIAL)) }
}

/** The cache objects under `root` that have no `.br` beside them. */
export const uncompressed = async (root: string) =>
  (await listed(root)).objects.filter((file) => !hasCopy(file, false))

/** Writes `<object>.br` at `COMPRESSION.quality` beside every cache object under `root` that has
 *  none, or, `newer`, has one older than itself; one file per core at a time on zlib's thread
 *  pool. Each copy is written whole under another name first, so an interrupted run leaves no
 *  short one. Returns how many it wrote and how many it kept. */
async function compressCacheObjects(root: string, { newer = true } = {}) {
  const { objects, partial } = await listed(root)
  await Promise.all(partial.map((file) => unlink(file)))
  const files = objects.filter((file) => !hasCopy(file, newer))
  const settings = { params: { [constants.BROTLI_PARAM_QUALITY]: COMPRESSION.quality } }
  let next = 0
  const worker = async () => {
    for (let file; (file = files[next++]) !== undefined;) {
      await writeFile(`${file}${PARTIAL}`, await compress(await readFile(file), settings))
      await rename(`${file}${PARTIAL}`, `${file}.br`)
    }
  }
  await Promise.all(Array.from({ length: availableParallelism() }, worker))
  return { written: files.length, kept: objects.length - files.length }
}

/** Compresses the cache folder `folder` in place (`compressCacheObjects`): only what its cook or an
 *  interrupted run left without a copy, unless its stamp names other settings than `COMPRESSION`,
 *  whose copies all go first. */
export async function compressCacheFolder(folder: string) {
  const stamp = resolve(folder, STAMP),
    settings = JSON.stringify(COMPRESSION)
  if (!existsSync(stamp) || readFileSync(stamp, 'utf8') !== settings) {
    const copies = (await readdir(folder, { recursive: true })).filter((f) => f.endsWith('.br'))
    await Promise.all(copies.map((file) => rm(resolve(folder, file), { force: true })))
    await writeFile(stamp, settings)
  }
  return compressCacheObjects(folder)
}

/** The deploy's step: every object of the downloaded caches, under the built site `root`, must
 *  come with its copy, published by `publish:caches`; anything else not compressed yet is. */
async function compressBuiltSite(root: string) {
  const site = resolve(ROOT, 'site')
  const missing: string[] = []
  for (const folder of cacheFolders()) {
    const built = resolve(root, relative(site, resolve(ROOT, folder)))
    if (!existsSync(built)) missing.push(relative(root, built))
    else missing.push(...(await uncompressed(built)).map((file) => relative(root, file)))
  }
  if (missing.length) {
    console.log(
      `::error::${missing.length} scene cache objects or folders came without their brotli ` +
        `copy (${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', …' : ''}), which ` +
        `'pnpm run publish:caches' writes beside them. On a Mac with a GPU, delete the release ` +
        `('node scripts/publish-site-caches.ts --tag' names it) and run 'pnpm run publish:caches' ` +
        `on this commit, then run the deploy again.`,
    )
    process.exit(1)
  }
  const { written, kept } = await compressCacheObjects(root, { newer: false })
  console.log(`${written} cache objects compressed under ${root}, ${kept} already were`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await compressBuiltSite(process.argv[2] ?? 'dist/site')
