import assert from 'node:assert/strict'
import test from 'node:test'
import { EDITOR_URL, navLinks, parseRoute, resolvePage } from './routes.ts'

test('the scene editor, published apart, keeps its rank in the header as a link that leaves the site', () => {
  const links = navLinks(parseRoute('#/fr/examples'))
  assert.deepEqual(
    links.map(({ name, href, current }) => [name, href, current]),
    [
      ['learn', '#/fr/learn/home', false],
      ['sandbox', '#/fr/sandbox', false],
      ['examples', '#/fr/examples', true],
      ['editor', EDITOR_URL, false],
      ['api', '#/fr/api', false],
    ],
  )
})

test("the editor's former address opens the home of its language, which points to the editor", () => {
  for (const hash of ['#/fr/editor', '#/ar/editor/scene']) {
    const route = parseRoute(hash)
    assert.deepEqual(resolvePage(route, []), { kind: 'home' }, hash)
  }
  assert.equal(parseRoute('#/ar/editor').locale, 'ar')
})
