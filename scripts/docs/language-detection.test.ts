// The portal's language: the route names it, and a route that names none takes the detected one,
// in order the reader's last choice, the browser, then English; the root is the English home,
// which sends away only a reader who picked another language by hand (`ROOT_LANGUAGE_SCRIPT`,
// `chosenHome`): it offers the detected language (`main.tsx`, `LanguageOffer`). The detector reads
// the browser's globals, so they are stood in before the portal's i18n module loads.
import assert from 'node:assert/strict'
import test from 'node:test'

const storage = new Map<string, string>()
const localStorage = {
  getItem: (key: string) => storage.get(key) ?? null,
  setItem: (key: string, value: string) => storage.set(key, value),
  removeItem: (key: string) => storage.delete(key),
}
Object.assign(globalThis, { localStorage, window: { localStorage } })
const browser = { languages: ['en-US'] }
Object.defineProperty(globalThis, 'navigator', { value: browser, configurable: true })
const { chosenHome, detectedLanguage, i18n, loadLanguage, rememberLanguage } =
  await import('../../site/app/i18n.ts')
const { parseRoute } = await import('../../site/app/portal/routes.ts')

/** The language a visit to `path` settles on, with this remembered choice and browser. */
const languageOf = async (path: string, remembered: string | null, languages: string[]) => {
  storage.clear()
  if (remembered) storage.set('trillion3d.language', remembered)
  browser.languages = languages
  await i18n.changeLanguage()
  return parseRoute(path, '', detectedLanguage()).locale
}

test('the route names the language first, then the last choice, then the browser, then English', async () => {
  assert.equal(await languageOf('/fr/api/createWorld/', 'en', ['en-US']), 'fr')
  assert.equal(await languageOf('/xx/learn/', 'fr', ['en-US']), 'fr')
  assert.equal(await languageOf('/xx/', null, ['fr-CA', 'en']), 'fr')
  assert.equal(await languageOf('/xx/', null, ['xx-XX']), 'en')
})

test('the root is the English home, whatever the reader was detected to read, which it offers', async () => {
  assert.equal(await languageOf('/', 'fr', ['fr-FR']), 'en')
  assert.equal(detectedLanguage(), 'fr')
  assert.equal(await languageOf('/', null, ['de-DE', 'en']), 'en')
  assert.equal(detectedLanguage(), 'de')
})

test('a language is remembered when chosen, not when shown, its words read first', async () => {
  storage.clear()
  assert.equal(i18n.getFixedT('fr')('nav.learn'), 'Learn')
  await loadLanguage('fr')
  await i18n.changeLanguage('fr')
  assert.notEqual(i18n.getFixedT('fr')('nav.learn'), 'Learn')
  // Landing on the English home shows English and remembers nothing (`useRoute`).
  assert.equal(storage.get('trillion3d.language'), undefined)
  rememberLanguage('fr')
  assert.equal(storage.get('trillion3d.language'), 'fr')
})

test('the root opens the home of a language picked by hand, never of one only shown', () => {
  storage.clear()
  rememberLanguage('fr')
  assert.equal(chosenHome(), undefined)
  storage.set('trillion3d.chosenLanguage', 'fr')
  assert.equal(chosenHome(), '/fr/')
  storage.set('trillion3d.chosenLanguage', 'en')
  assert.equal(chosenHome(), undefined)
})

test('a regional dictionary gives its own words, not its language’s or English', () => {
  // As if `site/i18n/pt-BR.json` were added: a supported code, and its words.
  ;(i18n.options.supportedLngs as string[]).push('pt-BR')
  i18n.addResourceBundle('pt-BR', 'translation', { nav: { learn: 'Aprender' } })
  assert.equal(i18n.getFixedT('pt-BR')('nav.learn'), 'Aprender')
})
