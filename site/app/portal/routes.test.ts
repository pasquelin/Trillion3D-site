import assert from 'node:assert/strict'
import test from 'node:test'
import {
  EDITOR_URL,
  legacyHashPath,
  navLinks,
  parseRoute,
  resolvePage,
  routeHref,
} from './routes.ts'

test('the scene editor, published apart, keeps its rank in the header as a link that leaves the site', () => {
  const links = navLinks(parseRoute('/fr/examples/'))
  assert.deepEqual(
    links.map(({ name, href, current }) => [name, href, current]),
    [
      ['learn', '/fr/', false],
      ['sandbox', '/fr/sandbox/', false],
      ['examples', '/fr/examples/', true],
      ['editor', EDITOR_URL, false],
      ['api', '/fr/api/', false],
    ],
  )
})

test("the editor's former address opens the home of its language, which points to the editor", () => {
  for (const path of ['/fr/editor/', '/ar/editor/scene/']) {
    const route = parseRoute(path)
    assert.deepEqual(resolvePage(route, []), { kind: 'home' }, path)
  }
  assert.equal(parseRoute('/ar/editor/').locale, 'ar')
})

test('every page is a folder under its language, the English home the root', () => {
  const cases: [Parameters<typeof routeHref>[0], string][] = [
    [{ locale: 'en', area: 'learn', id: 'home' }, '/'],
    [{ locale: 'fr', area: 'learn', id: 'home' }, '/fr/'],
    [{ locale: 'ja', area: 'learn', id: 'create-a-world' }, '/ja/learn/create-a-world/'],
    [{ locale: 'en', area: 'api', id: '' }, '/en/api/'],
    [{ locale: 'de', area: 'api', id: 'world.add' }, '/de/api/world.add/'],
    [{ locale: 'es', area: 'examples', id: 'a-first-world' }, '/es/examples/a-first-world/'],
    [{ locale: 'en', area: 'sandbox', id: '' }, '/en/sandbox/'],
    [{ locale: 'en', area: 'sandbox', id: 'a-first-world' }, '/en/sandbox/?example=a-first-world'],
  ]
  for (const [route, href] of cases) {
    assert.equal(routeHref(route), href)
    const [path, query] = href.split('?')
    assert.deepEqual(parseRoute(path, query), route, href)
  }
})

test('a former address with a hash still lands on its page', () => {
  assert.equal(legacyHashPath('#/fr/learn/create-a-world'), '/fr/learn/create-a-world/')
  assert.equal(legacyHashPath('#/en/learn/home'), '/')
  assert.equal(legacyHashPath('#/en/api'), '/en/api/')
  assert.equal(legacyHashPath('#/de/sandbox/a-first-world'), '/de/sandbox/?example=a-first-world')
  assert.equal(legacyHashPath('#main-content'), undefined)
  assert.equal(legacyHashPath(''), undefined)
})
