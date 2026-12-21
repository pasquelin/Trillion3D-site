import assert from 'node:assert/strict'
import test from 'node:test'
import { loadReactComponents } from './render-react.ts'
import type { PortalEntry } from '../../site/content/model.ts'
import { FOLDED_FIELDS } from '../../site/content/reference/sharedFields.inline.ts'
import { isFieldOf, sharedFields } from '../../site/content/reference/sharedFields.ts'
import reference from '../../site/content/reference/api.json' with { type: 'json' }

const entries = reference as PortalEntry[]
const byId = new Map(entries.map((entry) => [entry.id, entry]))

test('the first page that takes a long type spells it out, the next ones fold it', () => {
  const takes = (id: string, count: number) => ({
    id,
    parameters: [
      { name: 'options?', type: `Options${count}`, desc: '' },
      ...Array.from({ length: count }, (_, at) => ({
        name: `options.f${at}`,
        type: 'number',
        desc: '',
      })),
    ],
  })
  const folded = sharedFields([takes('a', 13), takes('b', 13), takes('c', 12), takes('d', 12)])
  assert.deepEqual(folded, { b: ['options?'] })
})

test('every folded table is whole on another page, and its type has a page to link to', () => {
  assert.ok(FOLDED_FIELDS['material.meshPhong'])
  for (const [id, names] of Object.entries(FOLDED_FIELDS))
    for (const name of names) {
      const own = byId.get(id)!.parameters!
      const { type } = own.find((row) => row.name === name)!
      assert.ok(byId.has(type), `${id}: ${type} has no page`)
      const texts = (rows: PortalEntry['parameters'], parent: string) =>
        rows!.filter((row) => isFieldOf(parent, row.name)).map(({ desc }) => desc)
      const holder = entries.find(
        (entry) =>
          entry.parameters?.some((row) => row.type === type) &&
          !FOLDED_FIELDS[entry.id] &&
          texts(entry.parameters, entry.parameters.find((row) => row.type === type)!.name).length,
      )
      assert.ok(holder, `${type} is spelt out nowhere`)
      const whole = holder.parameters!.find((row) => row.type === type)!.name
      assert.deepEqual(texts(own, name), texts(holder.parameters, whole), id)
    }
})

test('a page drawn by the build links a folded type and leaves its fields out', async () => {
  const render = (await loadReactComponents('site/app/prerender.tsx')) as {
    loadEntries(code: string): Promise<PortalEntry[]>
    renderPage(
      route: { locale: string; area: string; id: string },
      entries: PortalEntry[],
    ): Promise<string>
  }
  const fr = await render.loadEntries('fr')
  const draw = (id: string) => render.renderPage({ locale: 'fr', area: 'api', id }, fr)
  const folded = await draw('material.meshPhong')
  assert.ok(folded.includes('href="/fr/api/MaterialParameters/"'))
  const field = /emissive<wbr/
  assert.doesNotMatch(folded, field)
  assert.match(await draw('Material'), field)
})
