import test from 'node:test'
import assert from 'node:assert/strict'
import { dictionaryHits, jsonStrings, namesReport, siteNameHits } from './check-names.ts'

const PAGE = 'site/examples/a-page.html'
const terms = (hits: readonly { term: string }[]) => hits.map((hit) => hit.term)

test('a product named in a page is refused, with its line and the line it stands in', () => {
  const hits = siteNameHits(PAGE, '<p>A cube.</p>\n<p>As in Godot.</p>\n')
  const { kept } = namesReport(hits, [], [])
  assert.deepEqual(kept, [{ file: PAGE, line: 2, term: 'Godot', context: '<p>As in Godot.</p>' }])
})

test('an allowed file passes for its term and no other', () => {
  const hits = siteNameHits(PAGE, 'A Unity project, opened in Godot.')
  const { kept, unused } = namesReport(hits, [{ file: PAGE, terms: ['Unity'] }], [])
  assert.deepEqual(terms(kept), ['Godot'])
  assert.deepEqual(unused, [])
})

test('a dictionary value carries its path of keys, an array item by its index', () => {
  const source = '{\n  "a": {\n    "steps": ["one", "two"]\n  },\n  "b": "three"\n}\n'
  assert.deepEqual(
    jsonStrings(source).map(({ key, line, text }) => [key, line, text]),
    [
      ['a', 2, 'a'],
      ['a.steps', 3, 'steps'],
      ['a.steps.0', 3, 'one'],
      ['a.steps.1', 3, 'two'],
      ['b', 5, 'b'],
      ['b', 5, 'three'],
    ],
  )
})

test('an empty object in an array leaves the paths that follow it true', () => {
  const source = '{\n  "a": ["one", {}, "x", "y"],\n  "b": "two"\n}\n'
  assert.deepEqual(
    jsonStrings(source).map(({ key, line, text }) => [key, line, text]),
    [
      ['a', 2, 'a'],
      ['a.0', 2, 'one'],
      ['a.2', 2, 'x'],
      ['a.3', 2, 'y'],
      ['b', 3, 'b'],
      ['b', 3, 'two'],
    ],
  )
})

test('an escaped key and an escaped value come out decoded', () => {
  const source = String.raw`{ "k\"\\é": "v\"\\é" }`
  assert.deepEqual(
    jsonStrings(source).map(({ key, text }) => [key, text]),
    [
      ['k"\\é', 'k"\\é'],
      ['k"\\é', 'v"\\é'],
    ],
  )
})

test('a key that holds a dot reads as a nested path: the known limit, the two are one path', () => {
  const source = '{ "a.b": "one", "a": { "b": "two" } }'
  assert.deepEqual(
    jsonStrings(source).map(({ key, text }) => [key, text]),
    [
      ['a.b', 'a.b'],
      ['a.b', 'one'],
      ['a', 'a'],
      ['a.b', 'b'],
      ['a.b', 'two'],
    ],
  )
})

test("a dictionary's allowed key passes and another key of the same file is refused", () => {
  const file = 'site/examples/i18n/en.json'
  const source = JSON.stringify(
    { editor: { banner: 'Unreal Editor' }, other: { banner: 'Unreal Editor' } },
    null,
    2,
  )
  const keys = [{ dictionary: 'site/examples/i18n', key: /^editor\./, terms: ['Unreal'] }]
  const { kept, unused } = namesReport(dictionaryHits(file, source), [], keys)
  assert.deepEqual(
    kept.map(({ line, key, term }) => [line, key, term]),
    [[6, 'other.banner', 'Unreal']],
  )
  assert.deepEqual(unused, [])
  const german = [{ ...keys[0], languages: ['de'] }]
  assert.equal(namesReport(dictionaryHits(file, source), [], german).kept.length, 2)
})

test('"the reference" passes; the two veils under it do not, in any case', () => {
  assert.deepEqual(siteNameHits(PAGE, "The reference's signatures; the reference image."), [])
  const veils = [
    'As in the reference editor.',
    'The Reference Engine;',
    'referenceEngine',
    'useReferenceEngine',
    '// as in the reference',
    '// engine',
  ].join('\n')
  assert.deepEqual(terms(siteNameHits(PAGE, veils)), [
    'reference editor',
    'reference engine',
    'reference engine',
    'reference engine',
    'reference engine',
  ])
})

test('a French word with an accent passes; the initials of that engine do not', () => {
  const file = 'site/i18n/fr.json'
  assert.deepEqual(dictionaryHits(file, '{ "a": "Une lettre reçue, conçue, perçue." }'), [])
  assert.deepEqual(terms(dictionaryHits(file, '{ "a": "Une lettre UE 5." }')), ['UE'])
  assert.deepEqual(terms(siteNameHits(PAGE, 'Made in UE 5.')), ['UE'])
})

test('a content holding a NUL byte is a binary: no hit, even where it spells a product', () => {
  assert.deepEqual(siteNameHits('site/assets/blob', 'Made in Godot.\0\u0001'), [])
  assert.deepEqual(dictionaryHits('site/i18n/de.json', '{ "a": "Godot" }\0'), [])
  assert.deepEqual(terms(siteNameHits('site/assets/blob', 'Made in Godot.')), ['Godot'])
})

test('an allowed place that allows nothing is reported', () => {
  const { unused } = namesReport(
    siteNameHits(PAGE, 'A cube.'),
    [{ file: PAGE, terms: ['Unity'] }, { under: 'site/app/' }],
    [
      { dictionary: 'site/i18n', key: /^a$/, languages: ['de', 'it'], terms: ['Lumen'] },
      { dictionary: 'site/i18n', key: /^b$/, terms: ['Lumen'] },
    ],
  )
  assert.deepEqual(unused, [
    PAGE,
    'site/app/…',
    'site/i18n/{de,it}.json, key /^a$/',
    'site/i18n/*.json, key /^b$/',
  ])
})

test('an allowed value one of its languages no longer uses is reported for that language', () => {
  const source = '{ "a": "1000 Lumen", "b": "1000 Lumen" }'
  const hits = ['de', 'id'].flatMap((language) =>
    dictionaryHits(`site/examples/i18n/${language}.json`, source),
  )
  const keys = [
    {
      dictionary: 'site/examples/i18n',
      key: /^a$/,
      languages: ['de', 'id', 'it'],
      terms: ['Lumen'],
    },
    { dictionary: 'site/examples/i18n', key: /^b$/, terms: ['Lumen'] },
  ]
  const { kept, unused } = namesReport(hits, [], keys)
  assert.deepEqual(kept, [])
  assert.deepEqual(unused, ['site/examples/i18n/{it}.json, key /^a$/'])
})
