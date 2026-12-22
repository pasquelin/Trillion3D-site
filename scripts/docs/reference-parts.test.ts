import assert from 'node:assert/strict'
import test from 'node:test'
import { loadReactComponents } from './render-react.ts'
import { LANGUAGES } from '../../site/content/i18n/dictionary.ts'
import { entrySummary } from '../../site/content/model.ts'
import type { PortalEntry } from '../../site/content/model.ts'
import { bucketOf, BUCKETS } from '../../site/content/reference/bucket.ts'
import { searchText } from '../../site/content/reference/searchText.ts'
import { loadEntries as localize } from '../../site/app/portal/data.ts'
import {
  loadEntries,
  loadReference,
  loadSearch,
  referenceOf,
} from '../../site/app/portal/reference.ts'
import { REFERENCE } from '../../site/content/entries/reference.ts'

const CODES = LANGUAGES.map(({ code }) => code)
/** `value` as JSON reads it back: what a part holds once bundled. */
const asJson = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const ids = new Set(REFERENCE.map(({ id }) => id))
const referenceIn = (entries: PortalEntry[]) => entries.filter(({ id }) => ids.has(id))

test('a page of the reference reads its names, then its own entry whole, in its language', async () => {
  assert.equal(referenceOf('ja'), undefined)
  assert.ok(await loadReference('ja', 'createWorld'))
  const shown = referenceOf('ja')!
  const whole = referenceIn(await localize('ja'))
  assert.deepEqual(
    shown.map(({ id }) => id),
    whole.map(({ id }) => id),
  )
  shown.forEach((entry, at) => {
    const full = whole[at]
    if (entry.id === 'createWorld') assert.deepEqual(entry, asJson(full))
    else {
      // Every other entry by its name: what a menu and a link read of it.
      for (const field of ['id', 'section', 'kind', 'title', 'issue'] as const)
        assert.equal(entry[field], full[field], `${entry.id}.${field}`)
      assert.equal(entry.description, '')
      assert.equal(entry.signature, undefined)
    }
  })
})

test("the reference's index reads every entry's first line, as the whole entry gives it", async () => {
  assert.ok(await loadReference('fr', ''))
  const whole = referenceIn(await localize('fr'))
  referenceOf('fr')!.forEach((entry, at) =>
    assert.equal(entrySummary(entry), entrySummary(whole[at]), entry.id),
  )
})

test('the search reads every entry of the reference by name, with its text', async () => {
  const { entries, texts } = await loadSearch('de')
  const whole = referenceIn(await localize('de'))
  assert.equal(entries.length, whole.length)
  for (const entry of whole) assert.equal(texts[entry.id], searchText(entry), entry.id)
})

test('every entry has a part, spread over the buckets', () => {
  const sizes = Array.from({ length: BUCKETS }, () => 0)
  for (const { id } of REFERENCE) sizes[bucketOf(id)]++
  assert.ok(Math.max(...sizes) < (3 * REFERENCE.length) / BUCKETS, `buckets: ${sizes.join(' ')}`)
})

test('the build reads every entry whole, as its language gives it, in every language', async () => {
  for (const code of CODES)
    assert.deepEqual(asJson(await loadEntries(code)), asJson(await localize(code)), code)
})

test('a page of the reference the browser draws is the page the build wrote', async () => {
  // A fresh bundle: the browser's reads only, as `main.tsx` makes them, then the build's.
  const render = (await loadReactComponents('site/app/prerender.tsx')) as {
    renderPage: (route: object, entries?: PortalEntry[]) => Promise<string>
    loadEntries: (locale: string) => Promise<PortalEntry[]>
  }
  const routes = [
    { locale: 'ja', area: 'api', id: 'createWorld' },
    { locale: 'en', area: 'api', id: '' },
    { locale: 'fr', area: 'api', id: 'ShadowOptions' },
    { locale: 'ar', area: 'api', id: 'world.shadows' },
    { locale: 'fr', area: 'api', id: 'Material' },
    { locale: 'fr', area: 'api', id: 'material.meshPhong' },
  ]
  const browser: string[] = []
  for (const route of routes) browser.push(await render.renderPage(route))
  for (const [at, route] of routes.entries()) {
    const built = await render.renderPage(route, await render.loadEntries(route.locale))
    assert.equal(browser[at], built, `${route.locale}/api/${route.id}`)
    assert.doesNotMatch(built, /loading-spinner/)
  }
  // The table both take is written on the first page; the other links to its type and leaves it
  // out (`sharedFields`). Read here, where the renderer is loaded already: it holds 4 GB.
  const [whole, folded] = browser.slice(-2)
  const field = /emissive<wbr/
  assert.match(whole, field)
  assert.doesNotMatch(folded, field)
  assert.ok(folded.includes('href="/fr/api/MaterialParameters/"'))
})
