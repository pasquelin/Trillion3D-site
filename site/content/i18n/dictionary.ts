import { ENGLISH, LANGUAGE_META, OTHER_LANGUAGES } from './languages.inline.ts'
import type { Dictionary, Language } from './languages.inline.ts'
import type { Locale } from '../locale.ts'
import { once } from '../once.ts'

export type { Dictionary } from './languages.inline.ts'

/** The language every other one is checked against, and the one a missing language falls to. */
export const DEFAULT_LANGUAGE = 'en'

/** What the selector lists: each language's code (its file name) and how it names itself,
 *  English first. */
export const LANGUAGES = [
  DEFAULT_LANGUAGE,
  ...Object.keys(LANGUAGE_META).filter((code) => code !== DEFAULT_LANGUAGE),
].map((code) => ({ code, ...LANGUAGE_META[code] }))

export const isLanguage = (code: string | undefined) =>
  code !== undefined && Object.hasOwn(LANGUAGE_META, code)

/** The word `table` gives `key`, when it gives one: a table keyed by ids the code does not fix. */
export const wordFor = <T>(table: Record<string, T>, key: string) =>
  Object.hasOwn(table, key) ? table[key] : undefined

/** The languages read so far: English, bundled with the portal, and each language read. */
const loaded: Record<Locale, Language> = { [DEFAULT_LANGUAGE]: ENGLISH }
/** Each language being read, once; one that could not be read is asked for again next time. */
const reading = new Map<Locale, Promise<Language>>()

/** The language whose words `locale` reads now: its own once read, English until then. */
const codeOf = (locale: Locale) => (Object.hasOwn(loaded, locale) ? locale : DEFAULT_LANGUAGE)

/** The dictionary of `locale` once `loadWords` has read it; English until then. The written
 *  entries' prose is not in it: `proseOf`. */
export const dictionaryOf = (locale: Locale) => loaded[codeOf(locale)].words

/** The written entries of `locale` whose prose links the page of the example `id`
 *  (`/examples/<id>/`), read with its words: the same in the build and in the browser, whatever
 *  prose either has read. */
export const lessonsLinking = (locale: Locale, id: string): string[] =>
  wordFor(loaded[codeOf(locale)].linking, id) ?? []

/** Reads the language `code`, once: in the portal bundle each language is a chunk of its own,
 *  fetched when a page is first shown in it. An unknown language is English. */
function loadLanguageOf(code: Locale): Promise<Language> {
  if (Object.hasOwn(loaded, code)) return Promise.resolve(loaded[code])
  const read = wordFor(OTHER_LANGUAGES, code)
  if (!read) return Promise.resolve(ENGLISH)
  return once(reading, code, () => read().then(({ default: value }) => (loaded[code] = value)))
}

/** Reads the words of `code`: every word of its dictionary but the written entries' prose. */
export const loadWords = async (code: Locale) => (await loadLanguageOf(code)).words

/** Each language's prose read so far, by entry id: a new table each time an entry's is read. */
const proseTables: Record<Locale, Record<string, string>> = {}
const NO_PROSE: Record<string, string> = {}
const proseListeners = new Set<() => void>()
/** Each entry's prose being read, by `<language>/<id>`, once. */
const readingProse = new Map<string, Promise<void>>()

/** The written entries' prose (`written.<id>.html` in `site/i18n/`) of `locale` that `loadProse`
 *  has read, by entry id: the same table until another entry's is read. */
export const proseOf = (locale: Locale) => proseTables[codeOf(locale)] ?? NO_PROSE

/** Calls `listener` after each entry's prose is read; returns what stops it. */
export function onProse(listener: () => void) {
  proseListeners.add(listener)
  return () => void proseListeners.delete(listener)
}

/** Reads the prose of the written entry `id` in `code` (`proseOf`), once: in the portal bundle
 *  each entry's prose is a chunk of its own, fetched when its page is first shown. Nothing to read
 *  for an entry the language writes no prose for. */
export async function loadProse(code: Locale, id: string): Promise<void> {
  const language = await loadLanguageOf(code)
  const read = wordFor(language.prose, id)
  if (!read) return
  const owner = codeOf(code)
  return once(readingProse, `${owner}/${id}`, () =>
    read().then(({ default: html }) => {
      proseTables[owner] = { ...proseTables[owner], [id]: html }
      for (const listener of proseListeners) listener()
    }),
  )
}

/** Reads the whole dictionary of `code`, as its file holds it: its words and every written
 *  entry's prose. */
export async function loadDictionary(code: Locale): Promise<Dictionary> {
  const { words, prose } = await loadLanguageOf(code)
  await Promise.all(Object.keys(prose).map((id) => loadProse(code, id)))
  const html = proseOf(code)
  const written: Record<string, object> = words.written
  return {
    ...words,
    written: Object.fromEntries(
      Object.entries(written).map(([id, text]) => [
        id,
        Object.hasOwn(html, id) ? { ...text, html: html[id] } : text,
      ]),
    ) as Dictionary['written'],
  }
}

/** The word naming an entry's kind in `locale`: `kind.<kind>`, or the kind itself. */
export const kindName = (kind: string, locale: Locale) =>
  wordFor(dictionaryOf(locale).kind, kind) ?? kind
