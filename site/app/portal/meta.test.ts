import assert from 'node:assert/strict'
import test from 'node:test'
import { loadReactComponents } from '../../../scripts/docs/render-react.ts'
import type { PortalEntry } from '../../content/model.ts'
import FRENCH from '../../i18n/fr.json' with { type: 'json' }
import { descriptionBounds, lengthOf } from './searchLimits.ts'

const meta = (await loadReactComponents(
  'site/app/portal/meta.ts',
)) as unknown as typeof import('./meta.ts')
const { fitDescription, fitTitle, pageDescription, pageTitle } = meta

const ELLIPSIS = /(?:…|\.\.\.)$/

test('a title keeps the first form that fits 60 characters, and is cut at a word without an ellipsis', () => {
  const name = 'A see-through surface lit by the light volume'
  assert.equal(
    fitTitle([`${name} — Trillion3D guide`, `${name} · Trillion3D`, name]),
    `${name} · Trillion3D`,
  )
  const long = 'Une très longue leçon dont le titre dépasse à lui seul soixante caractères'
  const cut = fitTitle([`${long} — Guide Trillion3D`, `${long} · Trillion3D`, long])
  assert.equal(cut, 'Une très longue leçon dont le titre dépasse à lui seul')
  assert.doesNotMatch(cut, ELLIPSIS)
  assert.ok(lengthOf('同じ平面上のポスターと敷物 — WebGPU 3Dサンプル') <= 60)
})

test('every page title of the three languages fits 60 characters', () => {
  for (const locale of ['en', 'fr', 'ja']) {
    for (const page of [
      { kind: 'home' },
      { kind: 'examples' },
      { kind: 'api-index' },
      { kind: 'sandbox', id: '' },
      { kind: 'example', id: 'dense-geometry' },
    ] as const) {
      const title = pageTitle(page, locale)
      assert.ok(lengthOf(title) <= 60, `${locale} ${page.kind}: ${title}`)
      assert.doesNotMatch(title, ELLIPSIS)
    }
  }
})

test('a description stops at the last sentence end within its bounds, never in a word', () => {
  const sentence =
    'The camera is your eye in the world, placed in code and moved by the reader with the controls.'
  const text = `${sentence} It looks at a target. A third sentence that would run past the end of what a result shows.`
  const description = fitDescription(text, [], 'en')
  assert.equal(description, `${sentence} It looks at a target.`)
  assert.doesNotMatch(description, ELLIPSIS)
  // A full stop inside a name or an abbreviation does not end a sentence.
  const named =
    'Call world.add, e.g. with a mesh, to show it. It is drawn from the next frame on, in every view of the world that sees it.'
  assert.equal(fitDescription(named, [], 'en'), named)
})

test('a sentence longer than the bounds stops before its colon, and gains a stop', () => {
  const text =
    'A 12 m block of mountain terrain with a river valley, built from a height map written as a formula, banded by height: the sun lights it from the west while a mist rises along the river.'
  assert.equal(
    fitDescription(text, [], 'en'),
    'A 12 m block of mountain terrain with a river valley, built from a height map written as a formula, banded by height.',
  )
})

test('a description too short is completed by whole framing sentences, within 120 to 158', () => {
  const frames = [
    'Sound in a world, a lesson of the Trillion3D guide.',
    'Learn how the engine works and how to use it in your own pages.',
    'Trillion3D is a WebGPU 3D engine.',
  ]
  const short = 'The listener, sounds placed on nodes, attenuation and voices.'
  const description = fitDescription(short, frames, 'en')
  assert.ok(description.startsWith(short))
  const { min, max } = descriptionBounds('en')
  assert.ok(lengthOf(description) >= min && lengthOf(description) <= max, description)
  // A page with no words of its own is named, never framed like every other.
  assert.ok(fitDescription('', frames, 'en').startsWith(frames[0]))
})

test('French reads its own stops and frames', () => {
  // The French words of the site: a lesson's title and the frames of the guides.
  const { seo, written } = FRENCH
  const frames = ['', seo.guideFrame, seo.engineSentence]
  const text = `${written['sound-in-a-world'].title} : ${seo.guideFrame.slice(0, -1).toLowerCase()}`
  const description = fitDescription(text, frames, 'fr')
  assert.ok(description.startsWith(`${text}.`), description)
  assert.ok(lengthOf(description) >= 120 && lengthOf(description) <= 158, description)
})

test('Japanese is held to 50 to 80 characters, its sentences joined without a space', () => {
  assert.deepEqual(descriptionBounds('ja'), { min: 50, cut: 80, max: 80 })
  const text =
    '窓から日が差しこむ小さな部屋を作ります。その跳ね返りの光は、あらかじめ光のサンプルのグリッドにベイクしてあり、実行中には計算しません。最後の文はもう入りきらないほど長く続いていきます。'
  const description = fitDescription(
    text,
    ['', 'コードを読み、書きかえて実行できます。', 'Trillion3DはWebGPU 3Dエンジンです。'],
    'ja',
  )
  assert.equal(
    description,
    '窓から日が差しこむ小さな部屋を作ります。その跳ね返りの光は、あらかじめ光のサンプルのグリッドにベイクしてあり、実行中には計算しません。',
  )
  assert.ok(lengthOf(description) >= 50 && lengthOf(description) <= 80)
  const short = fitDescription(
    '小さな部屋を作ります。',
    ['', 'コードを読み、書きかえて実行できます。', 'Trillion3DはWebGPU 3Dエンジンです。'],
    'ja',
  )
  assert.ok(lengthOf(short) >= 50 && lengthOf(short) <= 80, short)
  assert.match(short, /^小さな部屋を作ります。コードを読み/)
})

test('two reference entries opening alike are told apart by the second one’s own name', () => {
  const summary =
    'A place the scene is captured from into a cube the surfaces around read as their distant light, a sphere of a radius or a box of the node scale.'
  const entry = (id: string): PortalEntry => ({
    id,
    title: id,
    section: 'object',
    kind: 'Type',
    description: '',
    summary,
  })
  const first = pageDescription({ kind: 'entry', entry: entry('SceneProbe') }, 'en')
  const second = pageDescription({ kind: 'entry', entry: entry('scene.probe()') }, 'en')
  assert.equal(pageDescription({ kind: 'entry', entry: entry('SceneProbe') }, 'en'), first)
  assert.notEqual(first, second)
  assert.ok(second.startsWith('scene.probe(): '), second)
  assert.ok(lengthOf(second) <= descriptionBounds('en').max)
})

test('a reference description names no source file nor private member, its bounds kept', () => {
  const entry = (id: string, summary: string): PortalEntry => ({
    id,
    title: id,
    section: 'object',
    kind: 'Type',
    description: '',
    summary,
  })
  const sorted = pageDescription(
    {
      kind: 'entry',
      entry: entry(
        'EvictionOrder',
        'The order pages leave memory in, sorted on the GPU (`../../../gpu/sort/sortWgsl.ts`), the least seen first. Its rules are those of `packages/math/src/geometry/frustum/frustum.ts`. A page in sight is never evicted before one out of it.',
      ),
    },
    'en',
  )
  assert.doesNotMatch(sorted, /\.ts\b|\/|\(\s*\)/)
  assert.match(
    sorted,
    /^The order pages leave memory in, sorted on the GPU, the least seen first\./,
  )
  assert.match(sorted, /A page in sight is never evicted/)
  const life = pageDescription(
    {
      kind: 'entry',
      entry: entry(
        'AudioLife',
        'How long a sound lives once it plays. It is held by WorldListener._life until it ends.',
      ),
    },
    'en',
  )
  assert.doesNotMatch(life, /_life/)
  for (const description of [sorted, life]) {
    const { min, max } = descriptionBounds('en')
    assert.ok(lengthOf(description) >= min && lengthOf(description) <= max, description)
  }
})
