import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { freshWorker } from './fresh-worker.ts'

/** What a run of the test's source module leaves in the thread that loaded it. */
const LOADS = '__freshWorkerLoads'

/** One build, as `docs:dev` runs it: `build` of `module` called in a worker of its own. */
async function build(module: string) {
  const worker = freshWorker(pathToFileURL(module))
  try {
    return await worker.call<string>('build')
  } finally {
    await worker.close()
  }
}

test("a source module changed between two builds is read as it is now, never from the builder's cache", async () => {
  const folder = mkdtempSync(join(tmpdir(), 'fresh-worker-'))
  // A source the build imports, as `pages.ts` imports `site/content/i18n/dictionary.ts`.
  const words = join(folder, 'words.ts')
  /** The source, giving `word`, counting its loads in the thread that loads it. */
  const write = (word: string) =>
    writeFileSync(
      words,
      [
        `const loads = ((globalThis as Record<string, number>).${LOADS} ?? 0) + 1`,
        `;(globalThis as Record<string, number>).${LOADS} = loads`,
        `export const WORD = '${word}'`,
        'export const LOADS = loads',
      ].join('\n'),
    )
  try {
    const builder = join(folder, 'builder.ts')
    writeFileSync(
      builder,
      "import { LOADS, WORD } from './words.ts'\nexport const build = () => `${WORD} ${LOADS}`\n",
    )
    write('first')
    assert.equal(await build(builder), 'first 1')
    write('second')
    // The second build reads the source as it is now, loaded once, in a thread of its own.
    assert.equal(await build(builder), 'second 1')
    // The builder's thread loaded no copy: a long-lived one (`docs:dev`) keeps none of them.
    assert.equal((globalThis as Record<string, unknown>)[LOADS], undefined)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("a build's failure rejects its call, with the module's error", async () => {
  const folder = mkdtempSync(join(tmpdir(), 'fresh-worker-failure-'))
  try {
    const builder = join(folder, 'builder.ts')
    writeFileSync(builder, "export const build = () => { throw new Error('no such page') }\n")
    await assert.rejects(build(builder), /no such page/)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
