import { build, type Metafile } from 'esbuild'
import { existsSync } from 'node:fs'
import { readdir, writeFile } from 'node:fs/promises'
import { basename, resolve } from 'node:path'
import { externalEngine, PROGRAM_TEXT } from './external-engine.ts'
import { inlineModules } from './inline-modules.ts'

/** The file beside `portal.js` naming, in load order, the modules every page fetches before the
 *  portal runs: `portal.js` and its static imports, each preloaded by the head (`pages.ts`). */
export const PORTAL_PRELOAD = 'portal.preload.json'

/** `entry` and every output it imports statically, at any depth, by their file names: what the
 *  browser fetches before `entry` runs. A chunk imported on demand (`import()`) is left to the
 *  page that asks for it. */
export function staticClosure(outputs: Metafile['outputs'], entry: string): string[] {
  const seen = new Set<string>()
  const visit = (path: string) => {
    if (seen.has(path) || !outputs[path]) return
    seen.add(path)
    for (const { path: imported, kind } of outputs[path].imports)
      if (kind === 'import-statement') visit(imported)
  }
  visit(entry)
  return [...seen].map((path) => basename(path))
}

/**
 * Bundles the React portal, `site/app/main.tsx`, as `portal.js` in `outdir`, with the areas the
 * app imports on demand (`App.tsx`) as chunks beside it, named `chunk-<hash>.js`: the server keeps
 * a hashed chunk a year (`^/runtime/chunk-[A-Za-z0-9]+\.js$`), as it keeps the engine's. Beside
 * them, `PORTAL_PRELOAD`.
 */
export async function buildPortal(root: string, outdir: string) {
  // The engine's runtime is built in the same folder first, with chunks of the same name: one the
  // portal would write over is refused, never replaced.
  const before = new Set(existsSync(outdir) ? await readdir(outdir) : [])
  const { metafile } = await build({
    absWorkingDir: root,
    entryPoints: { portal: 'site/app/main.tsx' },
    outdir,
    chunkNames: 'chunk-[hash]',
    splitting: true,
    bundle: true,
    minify: true,
    jsx: 'automatic',
    format: 'esm',
    target: 'es2022',
    define: { 'process.env.NODE_ENV': '"production"' },
    plugins: [externalEngine, inlineModules],
    loader: PROGRAM_TEXT,
    supported: { 'template-literal': false },
    logLevel: 'warning',
    metafile: true,
  })
  const written = Object.keys(metafile.outputs).map((path) => basename(path))
  const clashes = written.filter((name) => name !== 'portal.js' && before.has(name))
  if (clashes.length)
    throw new Error(`The portal writes over the runtime's files: ${clashes.join(', ')}`)
  const entry = Object.keys(metafile.outputs).find((path) => basename(path) === 'portal.js')!
  await writeFile(
    resolve(outdir, PORTAL_PRELOAD),
    `${JSON.stringify(staticClosure(metafile.outputs, entry))}\n`,
  )
}
