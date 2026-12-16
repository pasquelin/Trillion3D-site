import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import test from 'node:test'
import { build } from 'esbuild'
import { inlineModules } from './inline-modules.ts'
import { loadReactComponents } from './render-react.ts'
import {
  DEFAULT_LANGUAGE,
  dictionaryOf,
  LANGUAGES,
  loadDictionary,
  loadProse,
  loadWords,
  proseOf,
} from '../../site/content/i18n/dictionary.ts'
import { withProse } from '../../site/content/i18n/entries.ts'
import { courseEntries } from '../../site/content/course/page.ts'
import { writtenEntries } from '../../site/app/portal/written.ts'
import type { PortalEntry } from '../../site/content/model.ts'

type Written = Record<string, { title?: string; description?: string; html?: string }>
const fileOf = (code: string) =>
  JSON.parse(
    readFileSync(new URL(`../../site/i18n/${code}.json`, import.meta.url), 'utf8'),
  ) as Record<string, unknown> & { written: Written }
const CODES = LANGUAGES.map(({ code }) => code)

test('a part of an inline module is a chunk of its own, read on demand as Node reads it', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'inline-parts-'))
  try {
    const lazyPart = pathToFileURL(join(import.meta.dirname, '../../site/content/lazyPart.ts')).href
    writeFileSync(
      join(folder, 'parts.inline.ts'),
      [
        `import { lazyPart } from '${lazyPart}'`,
        "export const SMALL = { kept: 'in the entry' }",
        "export const BIG = { fr: lazyPart({ words: 'mots', prose: { a: lazyPart('<p>A</p>') } }) }",
        "export const SAME = [lazyPart('<p>A</p>'), lazyPart('<p>A</p>')]",
      ].join('\n'),
    )
    writeFileSync(
      join(folder, 'main.ts'),
      [
        "import { BIG, SAME, SMALL } from './parts.inline.ts'",
        'export const read = async () => {',
        '  const fr = (await BIG.fr()).default',
        '  const a = (await fr.prose.a()).default',
        '  const same = await Promise.all(SAME.map(async (part) => (await part()).default))',
        '  return { small: SMALL, words: fr.words, a, same }',
        '}',
      ].join('\n'),
    )
    const out = join(folder, 'out')
    await build({
      entryPoints: [join(folder, 'main.ts')],
      outdir: out,
      bundle: true,
      splitting: true,
      format: 'esm',
      plugins: [inlineModules],
      logLevel: 'silent',
    })
    const entry = readFileSync(join(out, 'main.js'), 'utf8')
    assert.ok(entry.includes('in the entry'))
    assert.ok(
      !entry.includes('mots') && !entry.includes('<p>A</p>'),
      'a part stays out of the entry',
    )
    // The language, and its prose once: the same part's code is the same chunk.
    assert.equal(readdirSync(out).filter((name) => name !== 'main.js').length, 2)
    const bundled = (await import(pathToFileURL(join(out, 'main.js')).href)) as {
      read: () => Promise<unknown>
    }
    const node = (await import(pathToFileURL(join(folder, 'main.ts')).href)) as typeof bundled
    const expected = {
      small: { kept: 'in the entry' },
      words: 'mots',
      a: '<p>A</p>',
      same: ['<p>A</p>', '<p>A</p>'],
    }
    assert.deepEqual(await bundled.read(), expected)
    assert.deepEqual(await node.read(), expected)
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})

test("a language's words hold no prose, which is read entry by entry", async () => {
  for (const code of CODES) {
    const words = await loadWords(code)
    const written: Written = words.written
    assert.ok(
      Object.values(written).every((text) => !('html' in text)),
      `${code}: prose among the words`,
    )
    assert.equal(dictionaryOf(code), words)
  }
  // English's words are its file but the prose, read before any other language.
  const english = fileOf(DEFAULT_LANGUAGE)
  for (const text of Object.values(english.written)) delete text.html
  assert.deepEqual(dictionaryOf(DEFAULT_LANGUAGE), english)
})

test('an entry read gives a new table of prose, the same one until the next', async () => {
  const before = proseOf('fr')
  await loadProse('fr', 'hlod')
  const after = proseOf('fr')
  assert.equal(after.hlod, fileOf('fr').written.hlod.html)
  assert.notEqual(after, before)
  await loadProse('fr', 'hlod')
  // An entry no language writes prose for reads nothing.
  await loadProse('fr', 'createWorld')
  assert.equal(proseOf('fr'), after)
  // A language the site does not have reads English's.
  await loadProse('xx', 'hlod')
  assert.equal(proseOf('xx').hlod, fileOf(DEFAULT_LANGUAGE).written.hlod.html)
  assert.equal(proseOf('xx'), proseOf(DEFAULT_LANGUAGE))
})

test('a written entry takes its prose once read, and entries made before take it too', async () => {
  const stale = writtenEntries('de')
  const id = 'temporal-antialiasing'
  assert.equal(stale.find((entry) => entry.id === id)?.html, undefined)
  assert.equal(withProse(stale, proseOf('de')), stale, 'nothing new: the same array')
  await loadProse('de', id)
  const html = fileOf('de').written[id].html
  const patched = withProse(stale, proseOf('de'))
  assert.equal(patched.find((entry) => entry.id === id)?.html, html)
  assert.deepEqual(writtenEntries('de'), patched)
  const others = (entries: PortalEntry[]) => entries.filter((entry) => entry.id !== id)
  others(patched).forEach((entry, at) => assert.equal(entry, others(stale)[at]))
})

test('no chapter of the course shares an id with a written entry that has prose', () => {
  const { written } = fileOf(DEFAULT_LANGUAGE)
  for (const { id } of courseEntries(DEFAULT_LANGUAGE))
    assert.equal(written[id]?.html, undefined, id)
})

test('the build writes a lesson whole, its prose in it, in every language', async () => {
  const render = (await loadReactComponents('site/app/prerender.tsx')) as {
    renderPage: (route: { locale: string; area: string; id: string }) => Promise<string>
  }
  for (const locale of ['en', 'fr', 'ja', 'ar']) {
    const html = await render.renderPage({ locale, area: 'learn', id: 'install' })
    const prose = fileOf(locale).written.install.html!
    assert.ok(html.includes(`<div class="trillion3d-prose">${prose}</div>`), `${locale}: no prose`)
  }
})

// Last: it reads every entry's prose, which the tests above read one by one.
test('every language reads whole as its file holds it, words and prose', async () => {
  for (const code of CODES) assert.deepEqual(await loadDictionary(code), fileOf(code), code)
})
