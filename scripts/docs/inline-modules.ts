import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads'
import type { Plugin } from 'esbuild'
import { partValue } from '../../site/content/lazyPart.ts'

/** The import path of a part, by the hash of its module. */
const PART_PATH = /^inline-part:([0-9a-f]+)$/
/** What stands for a part in a value's JSON until the part's `import()` replaces it. */
const PART_MARK = '\u0000inline-part:'
/** That mark as JSON writes it, a string of its own. */
const PART_IN_JSON = /"\\u0000inline-part:([0-9a-f]+)"/g

/** A module as the bundle holds it: the code of its exports, and the parts they name by hash. */
interface Inlined {
  contents: string
  parts: [string, string][]
}

/** The exports of the `.inline.ts` module at `path`, run now, as JavaScript (`Inlined`). */
async function inline(path: string): Promise<Inlined> {
  const parts = new Map<string, string>()
  /** `value` as JavaScript: its JSON, each part in it an `import()` of the part's module. */
  const code = (value: unknown): string =>
    String(
      JSON.stringify(value, (_key, held: unknown) => {
        const part = partValue(held)
        if (!part) return held
        const contents = `export default ${code(part.value)};`
        const hash = createHash('sha256').update(contents).digest('hex').slice(0, 20)
        parts.set(hash, contents)
        return PART_MARK + hash
      }),
    ).replace(PART_IN_JSON, (_mark, hash: string) => `() => import("inline-part:${hash}")`)
  const exports: Record<string, unknown> = await import(pathToFileURL(path).href)
  return {
    contents: Object.entries(exports)
      .map(([name, value]) => `export const ${name} = ${code(value)};`)
      .join('\n'),
    parts: [...parts],
  }
}

/** What the main thread asks a worker of `inlineWorker`, and what it answers. */
type Asked = { id: number; path: string }
type Answered = { id: number } & ({ inlined: Inlined } | { error: string })

/**
 * A worker that runs the `.inline.ts` modules of one build, each in its own fresh module cache.
 * Node never forgets a module it imported: a long-lived builder (`docs:dev`) that imported each
 * module again on every build, to see a file added since, kept every copy and the languages,
 * prompts and reference each read, until its heap ran out. The worker ends with its build, and
 * every module it imported with it.
 */
function inlineWorker() {
  const worker = new Worker(new URL(import.meta.url), { workerData: { inlineModules: true } })
  const pending = new Map<
    number,
    { resolve: (inlined: Inlined) => void; reject: (error: Error) => void }
  >()
  let next = 0
  let failure: Error | undefined
  const fail = (error: Error) => {
    failure = error
    for (const { reject } of pending.values()) reject(error)
    pending.clear()
  }
  worker.on('message', (answer: Answered) => {
    const asked = pending.get(answer.id)
    pending.delete(answer.id)
    if ('inlined' in answer) asked?.resolve(answer.inlined)
    else asked?.reject(new Error(answer.error))
  })
  worker.on('error', fail)
  worker.on('exit', (code) => fail(new Error(`The inline modules' worker exited with ${code}`)))
  return {
    inline: (path: string) =>
      new Promise<Inlined>((resolve, reject) => {
        if (failure) return reject(failure)
        const id = next++
        pending.set(id, { resolve, reject })
        worker.postMessage({ id, path } satisfies Asked)
      }),
    close: () => worker.terminate(),
  }
}

// The worker of `inlineWorker`: each module asked, run and given back as JavaScript.
if (!isMainThread && (workerData as { inlineModules?: boolean } | undefined)?.inlineModules)
  parentPort!.on('message', ({ id, path }: Asked) => {
    inline(path).then(
      (inlined) => parentPort!.postMessage({ id, inlined } satisfies Answered),
      (error: unknown) =>
        parentPort!.postMessage({
          id,
          error: String((error as Error)?.stack ?? error),
        } satisfies Answered),
    )
  })

/**
 * A `.inline.ts` module of the site reads files at load — the languages of `site/i18n/` — so a
 * language is added by adding its file. The bundle
 * never ships that reading: this plugin runs the module at build time and bundles its exports as
 * the JSON they hold. A part in them (`site/content/lazyPart.ts`) becomes a module of its own, its
 * value as JSON, and the part the `import()` that reads it: a chunk fetched on demand. A part's
 * module is named by the hash of its code, so the same build gives the same chunks. Each build
 * runs its modules afresh, in a worker of its own (`inlineWorker`), so a rebuild sees a file
 * added since the last one.
 */
export const inlineModules: Plugin = {
  name: 'inline-modules',
  setup(bundler) {
    // The code of each part met in this build, by its hash.
    const parts = new Map<string, string>()
    let worker: ReturnType<typeof inlineWorker> | undefined
    bundler.onLoad({ filter: /\.inline\.ts$/ }, async ({ path }) => {
      const inlined = await (worker ??= inlineWorker()).inline(path)
      for (const [hash, contents] of inlined.parts) parts.set(hash, contents)
      return { contents: inlined.contents, loader: 'js' }
    })
    bundler.onEnd(async () => {
      await worker?.close()
      worker = undefined
    })
    bundler.onResolve({ filter: PART_PATH }, ({ path }) => ({ path, namespace: 'inline-part' }))
    bundler.onLoad({ filter: /.*/, namespace: 'inline-part' }, ({ path }) => {
      const contents = parts.get(PART_PATH.exec(path)![1])
      return contents === undefined
        ? { errors: [{ text: `${path}: no inline module of this build holds this part` }] }
        : { contents, loader: 'js' }
    })
  },
}
