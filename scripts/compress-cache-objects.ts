/**
 * Pre-compresses scene-cache objects in brotli beside their originals, `<object>.br`: in each cache
 * folder on the Mac after its cook, published with the caches (`publish-site-caches.ts`). In a
 * built site (`site.yml`) it only checks that every cache object came with its copy.
 */
import { createReadStream, createWriteStream, existsSync, readFileSync, statSync } from 'node:fs'
import { readdir, rename, stat, unlink, utimes, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { relative, resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { pathToFileURL } from 'node:url'
import { constants, createBrotliCompress } from 'node:zlib'

/** A content-addressed object of a scene cache, geometry pages among them: binary, yet 11 to 24 %
 *  lighter in brotli. */
const OBJECT = /[\\/]objects[\\/][^\\/]+\.bin$/
/** The sidecars beside a scene cache's manifest that the engine reads whole — the ray tracing
 *  structures, the manifest pages' columns, the texture previews' pixels, the mesh imprints —: a
 *  quarter of their bytes or less in brotli (sponza 6.85 MB to 1.76). Never the distance fields
 *  or the source, which the engine reads by ranges. */
const WHOLE_SIDECAR =
  /[\\/](?:rayTracing|meshImprints|(?:manifest-page|preview-pixels)-[0-9a-f]{64})\.bin$/

/** The files of a scene cache sent in brotli. */
const SENT_IN_BROTLI = [OBJECT, WHOLE_SIDECAR]

/** A scene cache's file sent in brotli: an object (`OBJECT`) or a sidecar read whole
 *  (`WHOLE_SIDECAR`). The one rule the docs server (`docs/serve.ts`) and the deploy share. */
export const isCacheObject = (file: string) => SENT_IN_BROTLI.some((files) => files.test(file))

/** How the brotli copies are written: the quality and the files it applies to. The published
 *  caches' key holds it (`cachesKey`), and each compressed cache folder its stamp: a change of it
 *  compresses and publishes them anew. */
export const COMPRESSION = {
  quality: constants.BROTLI_MAX_QUALITY,
  files: SENT_IN_BROTLI.map((files) => files.source),
}

/** The stamp of a compressed cache folder: the `COMPRESSION` its copies were written with. */
const STAMP = 'compressed-with.json'
/** The suffix of a copy being written, renamed to `.br` once whole. */
const PARTIAL = '.br.partial'

/** Every file under `root`, absolute. */
const filesUnder = async (root: string) =>
  (await readdir(root, { recursive: true })).map((file) => resolve(root, file))

/** The cache objects under `root` that have no `.br` beside them. */
export async function uncompressed(root: string): Promise<string[]> {
  const files = new Set(await filesUnder(root))
  return [...files].filter((file) => isCacheObject(file) && !files.has(`${file}.br`))
}

/** Compresses the cache folders `folders` in place: writes `<object>.br` at `COMPRESSION.quality`
 *  beside every cache object that has none, or one older than itself. A folder whose stamp names
 *  other settings than `COMPRESSION` loses all its copies first, and the copies an interrupted run
 *  left half written go. One file per core at a time on zlib's thread pool, the folders' files in
 *  one queue, each streamed (a ray tracing sidecar nears the 2 GiB a file read whole may hold);
 *  each copy is written whole under another name first, so an interrupted run leaves no short one,
 *  and takes its object's date. Returns how many it wrote and how many it kept. */
export async function compressCacheFolders(folders: readonly string[]) {
  const settings = JSON.stringify(COMPRESSION)
  const queue: string[] = []
  let kept = 0
  for (const folder of folders) {
    const files = await filesUnder(folder),
      listed = new Set(files)
    const stamp = resolve(folder, STAMP)
    const current = existsSync(stamp) && readFileSync(stamp, 'utf8') === settings
    const gone = new Set(
      files.filter((file) => file.endsWith(PARTIAL) || (!current && file.endsWith('.br'))),
    )
    await Promise.all([...gone].map((file) => unlink(file)))
    if (!current) await writeFile(stamp, settings)
    for (const file of files.filter(isCacheObject)) {
      const copy = `${file}.br`
      const fresh =
        !gone.has(copy) &&
        listed.has(copy) &&
        // A date set by `utimes` goes through seconds as a float: read back, it may lie a millisecond
        // under its object's (run 50353365923), so a copy within one is its object's.
        statSync(copy).mtimeMs >= statSync(file).mtimeMs - 1
      if (fresh) kept++
      else queue.push(file)
    }
  }
  let next = 0
  const worker = async () => {
    for (let file; (file = queue[next++]) !== undefined;) {
      const { size, atime, mtime } = await stat(file)
      const params = {
        [constants.BROTLI_PARAM_QUALITY]: COMPRESSION.quality,
        [constants.BROTLI_PARAM_SIZE_HINT]: size,
      }
      await pipeline(
        createReadStream(file),
        createBrotliCompress({ params }),
        createWriteStream(`${file}${PARTIAL}`),
      )
      await rename(`${file}${PARTIAL}`, `${file}.br`)
      await utimes(`${file}.br`, atime, mtime)
    }
  }
  await Promise.all(Array.from({ length: availableParallelism() }, worker))
  return { written: queue.length, kept }
}

/** The deploy's step: every cache object of the built site `root`, all from the downloaded
 *  caches, must come with its copy, published by `publish:caches`; the runner writes none. */
async function checkBuiltSite(root: string) {
  const missing = (await uncompressed(root)).map((file) => relative(root, file))
  if (missing.length) {
    console.log(
      `::error::${missing.length} scene cache objects came without their brotli copy ` +
        `(${missing.slice(0, 3).join(', ')}${missing.length > 3 ? ', …' : ''}). In a downloaded ` +
        `cache, on a Mac with a GPU, delete the release ('node scripts/publish-site-caches.ts ` +
        `--tag' names it) and run 'pnpm run publish:caches' on this commit, then run the deploy ` +
        `again; outside one, the file is no cache object and 'isCacheObject' must not match it.`,
    )
    process.exit(1)
  }
  console.log(`Every cache object under ${root} has its brotli copy.`)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await checkBuiltSite(process.argv[2] ?? 'dist/site')
