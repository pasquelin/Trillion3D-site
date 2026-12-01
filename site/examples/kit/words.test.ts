import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { DIAGNOSTICS } from '#engine/packages/sdk-core/src/diagnostic/views.ts'
import { LOADING_WORDS } from '#engine/packages/sdk-browser/src/session/world/loading/steps.ts'
import { exampleWord, fetchWords, loadingWords, loadWords, statsWords, words } from './words.ts'

/** The examples' dictionaries, by language code. */
const dictionaries = () => {
  const folder = new URL('../i18n/', import.meta.url)
  return Object.fromEntries(
    readdirSync(folder)
      .filter((file) => file.endsWith('.json'))
      .map((file) => [
        file.replace(/\.json$/, ''),
        JSON.parse(readFileSync(new URL(file, folder), 'utf8')) as {
          kit: { loadingIndicator?: Record<string, string> }
        },
      ]),
  )
}

test("the engine's loading indicator takes the kit's loadingIndicator words, words only", async (t) => {
  const kit = {
    loading: { pages: 'Streaming the first view' },
    loadingIndicator: { fields: 'Champs de distance', fault: '{message} ({code})', odd: {} },
  }
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ kit })))
  await fetchWords('fr')
  assert.deepEqual(loadingWords(), { fields: 'Champs de distance', fault: '{message} ({code})' })
})

test("every step of the engine's loading indicator has its words in every language", () => {
  const keys = [...Object.keys(LOADING_WORDS), 'fault'].sort()
  for (const [language, dictionary] of Object.entries(dictionaries())) {
    const given = dictionary.kit.loadingIndicator ?? {}
    assert.deepEqual(Object.keys(given).sort(), keys, `${language}: kit.loadingIndicator keys`)
    for (const [key, word] of Object.entries(given))
      assert.ok(word.trim(), `${language}: kit.loadingIndicator.${key} is empty`)
    assert.match(given.fault, /\{message\}/, `${language}: fault lost {message}`)
    assert.match(given.fault, /\{code\}/, `${language}: fault lost {code}`)
  }
})

test("the English loading words are the engine's own, so a reworded step is seen here", () => {
  const english = dictionaries().en.kit.loadingIndicator ?? {}
  for (const [step, word] of Object.entries(LOADING_WORDS))
    assert.equal(english[step], word, `kit.loadingIndicator.${step}`)
})

test("the stats panel names the view modes in the kit's words, beside its own", async (t) => {
  const kit = {
    statsPanel: { 'control.view': { label: 'Picture', hint: 'What the world draws.' } },
    views: { beauty: 'Final image', xray: 'see-through' },
    viewHints: { xray: 'The edges of every triangle submitted.' },
  }
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ kit })))
  await fetchWords('en')
  assert.deepEqual(statsWords(), {
    'control.view': { label: 'Picture', hint: 'What the world draws.' },
    'view.beauty': { label: 'Final image', hint: undefined },
    'view.xray': { label: 'see-through', hint: 'The edges of every triangle submitted.' },
  })
})

test("every view mode the engine lists is named in the kit's words, with what it shows", () => {
  const english = JSON.parse(readFileSync(new URL('../i18n/en.json', import.meta.url), 'utf8')) as {
    kit: { views: Record<string, string>; viewHints: Record<string, string> }
  }
  const modes = Object.keys(DIAGNOSTICS)
  assert.deepEqual(
    modes.filter((mode) => !english.kit.views[mode]),
    [],
    'a mode without kit.views shows its raw key in every language',
  )
  assert.deepEqual(
    modes.filter((mode) => mode !== 'beauty' && !english.kit.viewHints[mode]),
    [],
    'a mode without kit.viewHints shows the engine English hint',
  )
})

test("a page's words fall back on the part its head says it shares, its own first", async (t) => {
  const dictionary = {
    car: { controls: { speed: 'Car speed' }, words: { title: 'Car' } },
    charts: {
      controls: { speed: 'Speed', pause: 'Pause' },
      words: { banner: '{shows}, right: {right}' },
    },
  }
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify(dictionary)))
  const page = {
    baseURI: 'https://site.test/examples/charts/car.html?lang=en',
    documentElement: {},
    querySelector: (selector: string) =>
      selector === 'meta[name="words"]' ? { content: 'charts' } : null,
    querySelectorAll: () => [],
  }
  // The page's address is the document's: its file names the example, `car`.
  Object.defineProperty(globalThis, 'document', { value: page, configurable: true })
  t.after(() => Reflect.deleteProperty(globalThis, 'document'))
  await loadWords(page as unknown as Document)
  assert.equal(exampleWord('', 'controls', 'speed'), 'Car speed')
  assert.equal(exampleWord('', 'controls', 'pause'), 'Pause')
  assert.equal(exampleWord('Count', 'controls', 'count'), 'Count')
  const say = words()
  assert.equal(say('title'), 'Car')
  assert.equal(say('banner', { shows: 'A bar', right: 'no trail' }), 'A bar, right: no trail')
})
