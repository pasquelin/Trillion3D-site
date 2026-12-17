import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { loadReactComponents } from './render-react.ts'
import { entriesIn, loadEntries } from '../../site/app/portal/data.ts'
import { apiIndex, apiMenu, learnMenu } from '../../site/app/layout/menus.ts'
import { entryArea, entryRoute } from '../../site/app/portal/routes.ts'
import type { SidebarMenu as SidebarMenuComponent } from '../../site/app/layout/SidebarMenu.tsx'

test('the API index documents each symbol with its own sentence, and lists no guide', async () => {
  // Loaded, not only listed: until its translation is read, a language shows the English words.
  for (const locale of ['en', 'fr'] as const) {
    const items = apiIndex(await loadEntries(locale), {
      locale,
      area: 'api',
      id: '',
    }).flatMap((group) => group.items)
    const summaries = items.map(({ summary }) => summary)
    assert.equal(new Set(summaries).size, summaries.length, `${locale}: a summary is shared`)
    // A symbol told apart from another of its name by a word in brackets is one still.
    for (const { label } of items)
      assert.doesNotMatch(label.replace(/ \([^()]*\)$/, ''), /\w \w/, `${locale}: ${label}`)
    // Every page of the reference in the index is linked from it.
    assert.ok(
      items.some(({ id }) => id === 'Side-common'),
      `${locale}: Side-common`,
    )
  }
})

test('a sidebar is an accordion that opens on the group holding the current page', async () => {
  const { SidebarMenu } = (await loadReactComponents('site/app/layout/SidebarMenu.tsx')) as {
    SidebarMenu: typeof SidebarMenuComponent
  }
  const entries = entriesIn('en')
  const groups = apiMenu(entries, { locale: 'en', area: 'api', id: 'multiplyMatrix4' })
  const holding = groups.findIndex((group) => group.items.some((item) => item.active))
  assert.ok(holding > 0)
  const html = renderToStaticMarkup(createElement(SidebarMenu, { groups }))
  const open = html
    .split('<details')
    .slice(1)
    .map((group) => /^[^>]* open=""/.test(group))
  assert.deepEqual(
    open.flatMap((isOpen, index) => (isOpen ? [index] : [])),
    [holding],
  )
  assert.equal(new Set(html.match(/<details name="[^"]+"/g)).size, 1, 'one accordion')
  const home = renderToStaticMarkup(
    createElement(SidebarMenu, { groups: apiMenu(entries, { locale: 'en', area: 'api', id: '' }) }),
  )
  assert.equal((home.match(/<details[^>]* open=""/g) ?? []).length, 1)
  assert.match(home, /^<ul[^>]*><li[^>]*><details[^>]* open=""/)
  assert.match(html, /class="flex min-w-0 menu-active" href="\/en\/api\/multiplyMatrix4\/"/)
})

test('one sidebar item at most is current, whatever the route', () => {
  const entries = entriesIn('en')
  const ids = new Set(
    apiMenu(entries, { locale: 'en', area: 'api', id: '' }).flatMap((group) =>
      group.items.map(({ href }) => decodeURIComponent(href.split('/').at(-2)!)),
    ),
  )
  for (const id of ids) {
    for (const menu of [
      apiMenu(entries, { locale: 'en', area: 'api', id }),
      learnMenu(entries, { locale: 'en', area: 'learn', id }),
    ]) {
      const active = menu.flatMap((group) => group.items).filter((item) => item.active)
      assert.ok(active.length <= 1, `${id}: ${active.map(({ label }) => label).join(', ')}`)
    }
  }
})

test('every menu item opens a written page, and a lesson titled by one word opens its lesson', async () => {
  for (const locale of ['en', 'de'] as const) {
    const entries = await loadEntries(locale)
    // The pages the build writes for the entries: each at its own id, in its own area.
    const written = new Set(entries.map((entry) => entryRoute(entry, locale)))
    const lessons = entries.filter((entry) => entryArea(entry) === 'learn')
    const oneWord = lessons.filter((entry) => /^[A-Za-z_$][\w$]*$/.test(entry.title ?? ''))
    assert.ok(oneWord.length > 0, `${locale}: no lesson titled by one word to prove the case`)
    for (const route of [
      { locale, area: 'learn' as const, id: 'home' },
      { locale, area: 'api' as const, id: '' },
    ]) {
      const items = [...learnMenu(entries, route), ...apiMenu(entries, route)].flatMap(
        (group) => group.items,
      )
      for (const { label, href } of items)
        assert.ok(written.has(href), `${locale}: "${label}" links to ${href}, which is not written`)
      for (const lesson of oneWord) {
        const links = items.filter(({ key }) => key.startsWith(`${lesson.id}:`))
        assert.ok(links.length > 0, `${locale}: ${lesson.id} is not in the menu`)
        for (const { href } of links) assert.equal(href, `/${locale}/learn/${lesson.id}/`)
      }
    }
  }
})
