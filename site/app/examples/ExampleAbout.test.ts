// What an example's page says under its scene, as the build writes it (`prerender.tsx`): a robot
// that runs no script, nor WebGPU, reads the example's words, its title and links into the site.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import reference from '../../content/reference/api.json' with { type: 'json' }
import en from '../../content/prompts/en.json' with { type: 'json' }
import fr from '../../content/prompts/fr.json' with { type: 'json' }
import { loadReactComponents } from '../../../scripts/docs/render-react.ts'
import { API_NAMES, EXAMPLE_APIS } from './apis.inline.ts'
import { pageSource, writtenEntries } from './list.ts'

const render = (await loadReactComponents('site/app/prerender.tsx')) as {
  renderPage(route: { locale: string; area: string; id: string }): Promise<string>
}

/** The text of `html` as a reader sees it: its tags gone, its entities read. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, '')

const plain = (text: string) => text.replace(/[`*]/g, '').replace(/^- /gm, '').replace(/\s+/g, '')

const apiPages = new Set((reference as { id: string }[]).map(({ id }) => id))

for (const [locale, prompts] of [
  ['en', en],
  ['fr', fr],
] as const) {
  test(`an example's page in ${locale} shows its title, its prompt, its API, its lesson and its source`, async () => {
    const id = 'a-first-world'
    const html = await render.renderPage({ locale, area: 'examples', id })
    const text = textOf(html)
    // One heading of the first level, shown.
    const headings = [...html.matchAll(/<h1([^>]*)>/g)]
    assert.equal(headings.length, 1)
    assert.doesNotMatch(headings[0][1], /sr-only/)
    // The prompt, whole: every paragraph of it.
    for (const paragraph of (prompts as Record<string, string>)[id].split(/\n\s*\n/))
      for (const line of paragraph.split('\n'))
        assert.ok(text.includes(plain(line)), `the prompt's line is missing: ${line}`)
    // Links to the reference's pages it calls, every one a page the build writes.
    const api = [...html.matchAll(new RegExp(`href="/${locale}/api/([^"/]+)/"`, 'g'))].map(
      ([, name]) => decodeURIComponent(name),
    )
    assert.ok(api.includes('createWorld'))
    for (const name of api) assert.ok(apiPages.has(name), `${name} has no page`)
    // The chapter of the course built on it.
    assert.ok(html.includes(`href="/${locale}/learn/create-a-world/"`))
    // Its source, folded, as its author wrote it.
    assert.match(html, /<details[^>]*>[\s\S]*<pre[^>]*><code>/)
    const source = readFileSync(
      new URL('../../examples/a-first-world.html', import.meta.url),
      'utf8',
    )
    // Whole, as React writes text: its markup escaped.
    const escaped = source
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#x27;')
    assert.ok(html.includes(`<code>${escaped}</code>`))
    // Nothing held behind a fallback for a script to reveal.
    assert.doesNotMatch(html, /<!--\$\?-->|<div hidden id="S:/)
  })
}

test('the page of an example and the examples index open on their title: no heading before the h1', async () => {
  for (const id of ['a-first-world', '']) {
    const html = await render.renderPage({ locale: 'fr', area: 'examples', id })
    assert.ok(html.includes('aria-labelledby="example-theme-'), 'the sidebar lists the themes')
    assert.equal(/<h[1-6][\s>]/.exec(html)?.[0], '<h1 ', id || 'index')
  }
})

test("a chart's page, which has no prompt, still writes its title and its source", async () => {
  const html = await render.renderPage({ locale: 'en', area: 'examples', id: 'cube' })
  assert.equal([...html.matchAll(/<h1[^>]*>/g)].length, 1)
  assert.match(html, /<details[^>]*>[\s\S]*<pre[^>]*><code>/)
})

test('every API an example names is an entry of the reference, and every example is read', () => {
  const written = new Set(writtenEntries.map(({ id }) => id))
  for (const name of API_NAMES) assert.ok(apiPages.has(name), `${name} has no page`)
  for (const [id, places] of Object.entries(EXAMPLE_APIS)) {
    assert.ok(written.has(id), `${id} is no written example`)
    for (const place of places) assert.ok(API_NAMES[place], `${id} names a missing entry`)
  }
  // The gallery's own examples all call the engine; the charts' page reads it through its kit.
  for (const entry of writtenEntries)
    if (entry.theme !== 'charts')
      assert.ok(EXAMPLE_APIS[entry.id], `${entry.id} (${pageSource(entry)}) names no API`)
})

test("an example's prompt is read alone, the same as its language's file gives it", async () => {
  const { loadPrompt } = await import('./prompt.ts')
  const hi = (await import('../../content/prompts/hi.json', { with: { type: 'json' } }))
    .default as Record<string, string>
  assert.equal(await loadPrompt('hi', 'a-campfire'), hi['a-campfire'])
  assert.equal(
    await loadPrompt('fr', 'a-first-world'),
    (fr as Record<string, string>)['a-first-world'],
  )
  // An unknown language reads English's; an example without a prompt has none.
  assert.equal(
    await loadPrompt('xx', 'a-first-world'),
    (en as Record<string, string>)['a-first-world'],
  )
  assert.equal(await loadPrompt('en', 'cube'), undefined)
})

test("an example's lessons are the guides whose prose links it, whatever prose was read before", async () => {
  // A fresh bundle: no lesson read yet in it.
  const fresh = (await loadReactComponents('site/app/prerender.tsx')) as typeof render
  const english = JSON.parse(
    readFileSync(new URL('../../i18n/en.json', import.meta.url), 'utf8'),
  ) as { written: Record<string, { html?: string }> }
  const written = new Set(writtenEntries.map(({ id }) => id))
  const [id, guides] = Object.entries(english.written)
    .flatMap(([guide, { html }]) =>
      [...(html ?? '').matchAll(/\/examples\/([\w-]+)\//g)].map(([, example]) => [example, guide]),
    )
    .reduce((found, [example, guide]) => {
      if (written.has(example)) found.set(example, [...(found.get(example) ?? []), guide])
      return found
    }, new Map<string, string[]>())
    .entries()
    .next().value!
  const before = await fresh.renderPage({ locale: 'en', area: 'examples', id })
  for (const guide of guides) {
    assert.ok(before.includes(`href="/en/learn/${guide}/"`), `${id}: ${guide} is not listed`)
    await fresh.renderPage({ locale: 'en', area: 'learn', id: guide })
  }
  // Once the guides' own pages have read their prose, the page is the same.
  assert.equal(await fresh.renderPage({ locale: 'en', area: 'examples', id }), before)
})
