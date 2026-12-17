import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import test from 'node:test'
import { build } from 'esbuild'
import { inlineModules } from './inline-modules.ts'

/** What a run of the test's inline module leaves in the thread that ran it. */
const RUNS = '__inlineModuleRuns'

test("each build runs its inline modules afresh, never in the builder's own module cache", async () => {
  const folder = mkdtempSync(join(tmpdir(), 'inline-fresh-'))
  const inline = join(folder, 'words.inline.ts')
  /** The module, giving `word`, counting its runs in the thread that runs it. */
  const write = (word: string) =>
    writeFileSync(
      inline,
      [
        `const runs = ((globalThis as Record<string, number>).${RUNS} ?? 0) + 1`,
        `;(globalThis as Record<string, number>).${RUNS} = runs`,
        `export const WORD = '${word}'`,
        'export const RUNS = runs',
      ].join('\n'),
    )
  const bundle = async () => {
    await build({
      entryPoints: [join(folder, 'main.ts')],
      outfile: join(folder, 'main.js'),
      bundle: true,
      format: 'esm',
      plugins: [inlineModules],
      logLevel: 'silent',
    })
    return readFileSync(join(folder, 'main.js'), 'utf8')
  }
  try {
    writeFileSync(join(folder, 'main.ts'), "export { RUNS, WORD } from './words.inline.ts'\n")
    write('first')
    const first = await bundle()
    write('second')
    const second = await bundle()
    assert.match(first, /"first"/)
    // The second build reads the module as it is now.
    assert.match(second, /"second"/)
    // Each run was the first of a fresh thread: no build kept the one before.
    assert.match(first, /RUNS = 1;/)
    assert.match(second, /RUNS = 1;/)
    // The builder imported no copy: a long-lived one (`docs:dev`) keeps none of them.
    assert.equal((globalThis as Record<string, unknown>)[RUNS], undefined)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("an inline module's failure fails its build, with the module's error", async () => {
  const folder = mkdtempSync(join(tmpdir(), 'inline-failure-'))
  try {
    writeFileSync(join(folder, 'broken.inline.ts'), "throw new Error('no such language')\n")
    writeFileSync(join(folder, 'main.ts'), "export * from './broken.inline.ts'\n")
    await assert.rejects(
      build({
        entryPoints: [join(folder, 'main.ts')],
        write: false,
        bundle: true,
        format: 'esm',
        plugins: [inlineModules],
        logLevel: 'silent',
      }),
      /no such language/,
    )
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
