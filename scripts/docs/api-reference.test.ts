// The API reference covers the whole published interface of `trillion3d`: every export of its
// four public entries (common, browser, Node, `llm`), every member of every family and of the world, each
// with a summary of its own and every row explained; its translations are `scripts/i18n-keys.ts`'s.
import assert from 'node:assert/strict'
import { readFileSync, realpathSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'
import generated from '../../site/content/reference/api.json' with { type: 'json' }
import * as browser from '#engine/packages/sdk/browser.ts'
import { entriesIn } from '../../site/app/portal/data.ts'
import { expandEntryLinks } from '../../site/app/portal/entryLinks.ts'
import { LEARN_SECTIONS } from '../../site/app/portal/routes.ts'
import { NOTES } from '../../site/content/entries/reference.ts'
import { entrySummary, FAMILIES, SECTIONS } from '../../site/content/model.ts'
import type { PortalEntry } from '../../site/content/model.ts'
import { enginePath } from '../api-reference/collect.ts'
import { ENGINE, ROOT } from '../engine.ts'
import { API_FILES } from '../generate-api-reference.ts'
import { assertUntracked } from '../git-paths.ts'
import { posixPath, repositoryFiles } from '#engine/scripts/git/repository-files.ts'
import { apiProgram, entryModules, PUBLIC_ENTRIES } from '../sdk-api-model.ts'

const api = entriesIn('en').filter((entry) => !LEARN_SECTIONS.includes(entry.section))
const ids = new Set(api.map((entry) => entry.id))

test('every export of the four public entries has an entry of its own', () => {
  const program = apiProgram()
  const checker = program.getTypeChecker()
  for (const [entry, module] of entryModules(program, PUBLIC_ENTRIES))
    for (const symbol of checker.getExportsOfModule(module))
      assert.ok(ids.has(symbol.name), `${entry}: ${symbol.name} has no entry`)
})

test('every member of every family has an entry of its own', () => {
  const families = browser as unknown as Record<string, Record<string, unknown>>
  for (const family of FAMILIES) {
    assert.ok(ids.has(family), `the ${family} family has no entry`)
    for (const member of Object.keys(families[family]))
      assert.ok(ids.has(`${family}.${member}`), `${family}.${member} has no entry`)
  }
  assert.ok(ids.has('createWorld'))
  assert.ok(
    api.some((entry) => entry.id.startsWith('world.')),
    'the world lists no member',
  )
})

test('every entry says what it is in a summary of its own, and every member row too', () => {
  const seen = new Map<string, string>()
  for (const entry of api) {
    const summary = entrySummary(entry)
    assert.ok(summary, `${entry.id} has no summary`)
    const twin = seen.get(summary)
    assert.ok(!twin, `${entry.id} and ${twin} share the summary "${summary}"`)
    seen.set(summary, entry.id)
    for (const row of entry.members ?? [])
      assert.ok(row.desc, `${entry.id}: the member ${row.name} has no description`)
  }
})

test('no two items of the index lead to the same page', () => {
  const links = expandEntryLinks(api).map(({ id }) => id)
  assert.equal(new Set(links).size, links.length)
})

test('the reference opens on the world and its families, each entry in its module section', () => {
  const families = SECTIONS.slice(SECTIONS.indexOf('world'), SECTIONS.indexOf('math-utilities'))
  assert.equal(families[0], 'world')
  for (const id of families.slice(1))
    assert.ok(id === 'constants' || FAMILIES.includes(id), `${id} is not a family`)
  const sections = new Set(SECTIONS)
  for (const entry of api)
    assert.ok(sections.has(entry.section), `${entry.id}: unknown section ${entry.section}`)
})

test('every code an EngineError is thrown with is explained on its page', () => {
  const thrown =
    /(?:new EngineError|sceneNodeFail)\(\s*(?:[^'(),]*\?\s*)?'([A-Z][A-Z0-9_]+)'(?:\s*:\s*'([A-Z][A-Z0-9_]+)')?/g
  const codes = new Set<string>()
  for (const file of repositoryFiles(ENGINE) ?? [])
    if (/^packages\/.*\.m?ts$/.test(file) && !file.includes('.test.'))
      for (const match of readFileSync(join(ENGINE, file), 'utf8').matchAll(thrown))
        for (const code of match.slice(1)) if (code) codes.add(code)
  assert.ok(codes.size > 0, 'no thrown code found')
  const page = api.find(({ id }) => id === 'EngineError')
  const explained = new Set(page?.values?.filter(({ desc }) => desc).map(({ name }) => name))
  for (const code of codes) assert.ok(explained.has(code), `EngineError: ${code} is not explained`)
})

test('a written note completes a generated entry, never stands alone', () => {
  const generatedIds = new Set((generated as PortalEntry[]).map(({ id }) => id))
  for (const id of NOTES.keys()) assert.ok(generatedIds.has(id), `note ${id} completes nothing`)
})

test('a destructured parameter is named in the signatures, never by its placeholder', () => {
  const placeholders = (generated as PortalEntry[]).filter(({ signature }) =>
    /\b__\d/.test(signature ?? ''),
  )
  assert.deepEqual(
    placeholders.map(({ id }) => id),
    [],
  )
})

/** Every text of a generated value, with where it sits: `RagdollCalls.members[3].type`. */
function textsOf(value: unknown, at: string): [string, string][] {
  if (typeof value === 'string') return [[at, value]]
  if (!value || typeof value !== 'object') return []
  return Object.entries(value).flatMap(([key, item]) => textsOf(item, `${at}.${key}`))
}

test('no text of the generated reference holds a path of the machine that built it', () => {
  const folders = [ROOT, ENGINE, realpathSync(ENGINE)].map(posixPath)
  // A home folder, or a path from a drive letter (never the `s:/` of an address's `https://`).
  const machine = /\/Users\/|\/home\/|(?<![\w.])[A-Za-z]:[\\/]/
  const held = (generated as PortalEntry[]).flatMap((entry) =>
    textsOf(entry, entry.id).filter(
      ([, text]) =>
        machine.test(text) || folders.some((folder) => posixPath(text).includes(folder)),
    ),
  )
  assert.deepEqual(
    held.map(([at, text]) => `${at}: ${text}`),
    [],
  )
})

test('a source file reads by its path in the engine or by its package, never the machine', () => {
  const roots = ['/site/.engine', '/real/engine']
  const cases: [string, string][] = [
    ['/site/.engine/packages/core/a.ts', 'packages/core/a.ts'],
    ['/real/engine/packages/core/a.ts', 'packages/core/a.ts'],
    ['/site/.engine/node_modules/.pnpm/p@1.2.3/node_modules/p/x.d.ts', 'p/x.d.ts'],
    ['/site/.engine/node_modules/.pnpm/@scope+p@1/node_modules/@scope/p/x.d.ts', '@scope/p/x.d.ts'],
    ['/site/.engine/node_modules/p/x.d.ts', 'p/x.d.ts'],
    [
      '/site/node_modules/.pnpm/typescript@5/node_modules/typescript/lib/x.d.ts',
      'typescript/lib/x.d.ts',
    ],
    ['/tmp/x.ts', 'x.ts'],
  ]
  for (const [file, path] of cases) assert.equal(enginePath(file, roots), path, file)
  // A root that itself stands in a `node_modules` is no package.
  assert.equal(
    enginePath('/x/node_modules/eng/packages/a.ts', ['/x/node_modules/eng']),
    'packages/a.ts',
  )
})

test('a generic type reads by the public names of its arguments, never through a file', () => {
  const calls = (generated as PortalEntry[]).find(({ id }) => id === 'RagdollCalls')
  const catalogue = calls?.members?.find(({ name }) => name === 'catalogue()')
  assert.equal(catalogue?.type, 'Promise<RagdollCatalogue>')
})

test('a type printed with no file keeps the text of the checker, never another name', () => {
  const entries = generated as PortalEntry[]
  const tools = entries.find(({ id }) => id === 'TRILLION3D_RUNTIME_TOOLS')
  assert.equal(tools?.signature, 'const TRILLION3D_RUNTIME_TOOLS: Trillion3dTool[]')
  const cine = entries.find(({ id }) => id === 'camera.cine')
  assert.equal(
    cine?.signature,
    'camera.cine(options?: FilmCameraOptions): Promise<FilmCameraClass>',
  )
  assert.equal(cine?.returns?.type, 'Promise<FilmCameraClass>')
})

test('the generated API files are never tracked: git ignores them, every reader writes them', () => {
  assertUntracked(Object.values(API_FILES), ROOT)
})
