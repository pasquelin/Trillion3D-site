// The charts section: one example per chart of the engine (`bench/kit/charts/index.ts`), in its
// order, each served from the section's one page; a chart's words in the site are the engine's in
// English (the other languages follow English, `check:i18n`, `check:translations`), and every
// control it declares is named. A chart added, renamed or reworded in the engine fails here until
// the site's words follow it.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { CHARTS } from '#engine/bench/kit/charts/index.ts'
import type { WordTree } from '../../examples/kit/words.ts'
import { exampleTitle, hasPrompt, pageSource, themedEntries } from './list.ts'

/** The section's one page, which every chart's address serves. */
const PAGE = 'examples/charts/chart.html'

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const english = JSON.parse(read('examples/i18n/en.json')) as WordTree
const section = themedEntries.at(-1)!

/** The word at `path` under `tree`, when there is one. */
const wordAt = (tree: WordTree | string | undefined, path: readonly string[]) =>
  path.reduce<WordTree | string | undefined>(
    (node, key) => (typeof node === 'object' ? node[key] : undefined),
    tree,
  )

test("the charts section comes last, the engine's charts in the order its index lists them", () => {
  assert.equal(section.theme, 'charts')
  assert.deepEqual(
    section.ready.map(({ id }) => id),
    CHARTS.map(({ id }) => id),
  )
  for (const entry of section.ready) {
    assert.equal(entry.file, `examples/charts/${entry.id}.html`)
    assert.equal(pageSource(entry), PAGE)
    assert.equal(hasPrompt(entry), false, `${entry.id}: its world is the engine's, no prompt`)
  }
})

test("a chart's English words are the engine's: its title in the list, its words in its page", () => {
  for (const { id, title, shows, right } of CHARTS) {
    assert.equal(exampleTitle(id, 'en'), title, `gallery.titles.${id}`)
    assert.deepEqual(wordAt(english, [id, 'words']), { title, shows, right }, `${id}.words`)
  }
})

test("every chart's control is named, and every choice that is not a number, in the shared part", () => {
  const shared = /<meta name="words" content="([^"]+)"/.exec(read(PAGE))?.[1]
  assert.ok(shared, `${PAGE} names no part of the words it shares`)
  assert.match(String(wordAt(english, [shared, 'words', 'banner'])), /\{shows\}.*\{right\}/s)
  /** Whether the page of the chart `id` has a word at `path`: its own, or the shared part's. */
  const named = (id: string, ...path: string[]) =>
    [id, shared].some((part) => typeof wordAt(english, [part, ...path]) === 'string')
  for (const { id, controls = {} } of CHARTS)
    for (const [key, spec] of Object.entries(controls)) {
      assert.ok(named(id, 'controls', key), `${id}: no label for its control ${key}`)
      if (typeof spec !== 'object' || typeof spec[0] !== 'string') continue
      for (const option of spec as readonly string[])
        if (Number.isNaN(Number(option)))
          assert.ok(named(id, 'choices', key, option), `${id}: no word for ${key} ${option}`)
    }
})

test("the shared part names only what a chart declares, and no control changes the chart", () => {
  const shared = /<meta name="words" content="([^"]+)"/.exec(read(PAGE))![1]!
  const declared = CHARTS.flatMap(({ controls = {} }) => Object.entries(controls))
  const named = wordAt(english, [shared, 'controls']) as WordTree
  for (const key of Object.keys(named))
    assert.ok(
      declared.some(([declaredKey]) => declaredKey === key),
      `${shared}.controls.${key} is declared by no chart`,
    )
  const choices = wordAt(english, [shared, 'choices']) as WordTree
  for (const [key, words] of Object.entries(choices))
    for (const option of Object.keys(words as WordTree))
      assert.ok(
        declared.some(
          ([declaredKey, spec]) =>
            declaredKey === key && Array.isArray(spec) && (spec as readonly unknown[]).includes(option),
        ),
        `${shared}.choices.${key}.${option} is an option of no chart`,
      )
  // One page per chart, so no setting may switch to another chart: no choice lists a chart's id.
  const ids = new Set(CHARTS.map(({ id }) => id))
  for (const [key, spec] of declared)
    if (Array.isArray(spec))
      for (const option of spec as readonly unknown[])
        assert.ok(!ids.has(String(option)), `the control ${key} switches to the chart ${option}`)
})
