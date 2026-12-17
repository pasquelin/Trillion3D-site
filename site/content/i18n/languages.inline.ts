import type english from '../../i18n/en.json'
import { readJsonFolder } from './jsonFolder.ts'
import { lazyPart } from '../lazyPart.ts'
import type { LazyPart } from '../lazyPart.ts'

/** How a language names itself, in its dictionary's `meta`. */
interface LanguageMeta {
  name: string
  abbr: string
  hreflang: string
  /** The ISO 3166 region code of the flag the selector shows beside it (`scripts/docs/build-flags.ts`). */
  flag: string
  rtl: boolean
  /** The banner the English home shows a reader whose language this is: that the site exists in
   *  it, the link to the same page in it, the name of the button that closes the banner. */
  offer: string
  offerLink: string
  offerClose: string
}

/** A language's dictionary: its `meta`, then the portal's words by namespace, English the model. */
export type Dictionary = typeof english

/** A language as the portal reads it: its words, every written entry's prose (`written.<id>.html`,
 *  most of the weight) left out of them and read on its own, entry by entry. */
export interface Language {
  words: Dictionary
  prose: Record<string, LazyPart<string>>
  /** The written entries whose prose links each example's page (`/examples/<id>/`), by example id:
   *  what an example's page lists without reading the prose. */
  linking: Record<string, string[]>
}

/** An example's page as a prose links it, whatever the language before it: its id. */
const EXAMPLE_LINK = /\/examples\/([\w-]+)\//g

/** The dictionaries of `site/i18n/`, by language code. A language is added by adding its file. */
const files = readJsonFolder<Dictionary>(new URL('../../i18n/', import.meta.url), /^(.+)\.json$/)

/** `words` as the portal reads them: each written entry's prose taken out into a part of its own. */
function languageOf(words: Dictionary): Language {
  const prose: Language['prose'] = {}
  const linking: Language['linking'] = {}
  const written: Record<string, { title?: string; description?: string; html?: string }> =
    words.written
  for (const [id, text] of Object.entries(written))
    if (text.html !== undefined) {
      for (const example of new Set([...text.html.matchAll(EXAMPLE_LINK)].map(([, at]) => at)))
        (linking[example] ??= []).push(id)
      prose[id] = lazyPart(text.html)
      delete text.html
    }
  return { words, prose, linking }
}

/** The `meta` of every dictionary of `site/i18n/`, by language code: what the selector lists and
 *  the route accepts before any other dictionary loads. */
export const LANGUAGE_META = Object.fromEntries(
  Object.entries(files).map(([code, { meta }]) => [code, meta as LanguageMeta]),
)

/** English, the language every other one is checked against and falls to: bundled with the
 *  portal, its prose still read entry by entry. */
export const ENGLISH = languageOf(files.en)

/** Every other language, read the first time a page is shown in it. */
export const OTHER_LANGUAGES: Record<string, LazyPart<Language>> = Object.fromEntries(
  Object.entries(files)
    .filter(([code]) => code !== 'en')
    .map(([code, words]) => [code, lazyPart(languageOf(words))]),
)
