import { createHash } from 'node:crypto'
import { pathToFileURL } from 'node:url'
import type { Plugin } from 'esbuild'
import { partValue } from '../../site/content/lazyPart.ts'

/** The import path of a part, by the hash of its module. */
const PART_PATH = /^inline-part:([0-9a-f]+)$/
/** What stands for a part in a value's JSON until the part's `import()` replaces it. */
const PART_MARK = '\u0000inline-part:'
/** That mark as JSON writes it, a string of its own. */
const PART_IN_JSON = /"\\u0000inline-part:([0-9a-f]+)"/g

/**
 * A `.inline.ts` module of the site reads files at load — the languages of `site/i18n/` — so a
 * language is added by adding its file. The bundle
 * never ships that reading: this plugin runs the module at build time and bundles its exports as
 * the JSON they hold. A part in them (`site/content/lazyPart.ts`) becomes a module of its own, its
 * value as JSON, and the part the `import()` that reads it: a chunk fetched on demand. A part's
 * module is named by the hash of its code, so the same build gives the same chunks.
 */
export const inlineModules: Plugin = {
  name: 'inline-modules',
  setup(bundler) {
    // The code of each part met in this build, by its hash.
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

    bundler.onLoad({ filter: /\.inline\.ts$/ }, async ({ path }) => {
      // A fresh copy on every build, so a rebuild sees a file added since the last one.
      const exports: Record<string, unknown> = await import(
        `${pathToFileURL(path).href}?build=${Date.now()}`
      )
      return {
        contents: Object.entries(exports)
          .map(([name, value]) => `export const ${name} = ${code(value)};`)
          .join('\n'),
        loader: 'js',
      }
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
