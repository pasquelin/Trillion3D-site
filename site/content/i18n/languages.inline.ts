import { readJsonFolder } from './jsonFolder.ts'

/** How a language names itself, in its dictionary's `meta`. */
interface LanguageMeta {
  name: string
  abbr: string
  hreflang: string
  /** The ISO 3166 region code of the flag the selector shows beside it (`scripts/docs/build-flags.ts`). */
  flag: string
  rtl: boolean
}

/** The `meta` of every dictionary of `site/i18n/`, by language code: what the selector lists and
 *  the route accepts before any other dictionary loads. A language is added by adding its file. */
export const LANGUAGE_META = Object.fromEntries(
  Object.entries(
    readJsonFolder<{ meta: LanguageMeta }>(new URL('../../i18n/', import.meta.url), /^(.+)\.json$/),
  ).map(([code, { meta }]) => [code, meta]),
)

/** The languages written right to left, by code: those whose dictionary's `meta.rtl` says so. The
 *  examples' documents mirror in them (`site/examples/kit/words.ts`) as the portal does
 *  (`useRoute`). */
export const RIGHT_TO_LEFT = Object.entries(LANGUAGE_META)
  .filter(([, { rtl }]) => rtl)
  .map(([code]) => code)
