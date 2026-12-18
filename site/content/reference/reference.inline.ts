import { existsSync, readFileSync } from 'node:fs'
import { bucketOf, BUCKETS } from './bucket.ts'
import { searchText } from './searchText.ts'
import type { ReferenceText } from './translate.ts'
import { referenceFrames } from '../entries/reference.ts'
import { localizeWith } from '../i18n/entries.ts'
import type { WrittenText } from '../i18n/entries.ts'
import { readJsonFolder } from '../i18n/jsonFolder.ts'
import { lazyPart } from '../lazyPart.ts'
import type { LazyPart } from '../lazyPart.ts'
import { entrySummary } from '../model.ts'
import type { PortalEntry } from '../model.ts'

/** What every page of the reference draws of an entry that is not its own: the menu's names and
 *  links, the address an alias leads to (`canonicalEntryId`). */
export type ReferenceName = Pick<PortalEntry, 'id' | 'section' | 'kind' | 'title' | 'issue'>

/** The reference in one language, as the portal reads it: each piece a part of its own. */
export interface ReferenceLanguage {
  /** Every entry's name, in the reference's order. */
  names: LazyPart<ReferenceName[]>
  /** Every entry's first line (`entrySummary`), by id: what the reference's index lists. */
  leads: LazyPart<Record<string, string>>
  /** Every entry's text the site search reads, by id. */
  search: LazyPart<Record<string, string>>
  /** Every entry whole, its page, by id, in the part `bucketOf` gives it. */
  pages: LazyPart<Record<string, LazyPart<PortalEntry>>>[]
}

// The files are read here, never through the modules that read them for a page: a rebuild in the
// same process (`docs:dev`) sees them as they are now.
const read = <T>(url: URL): T => JSON.parse(readFileSync(url, 'utf8')) as T
const frames = referenceFrames(read(new URL('./api.json', import.meta.url)))
const dictionaries = readJsonFolder<{ written: Record<string, WrittenText | undefined> }>(
  new URL('../../i18n/', import.meta.url),
  /^(.+)\.json$/,
)

/** The reference in the language `code`: its translation (`api.<code>.json`, English while it has
 *  none), then its written words. */
function referenceIn(code: string): ReferenceLanguage {
  const translation = new URL(`./api.${code}.json`, import.meta.url)
  const entries = localizeWith(
    frames,
    dictionaries[code].written,
    {},
    code !== 'en' && existsSync(translation)
      ? read<Record<string, ReferenceText>>(translation)
      : {},
  )
  const pages = Array.from({ length: BUCKETS }, (): Record<string, LazyPart<PortalEntry>> => ({}))
  for (const entry of entries) pages[bucketOf(entry.id)][entry.id] = lazyPart(entry)
  return {
    names: lazyPart(
      entries.map(({ id, section, kind, title, issue }) => ({ id, section, kind, title, issue })),
    ),
    leads: lazyPart(Object.fromEntries(entries.map((entry) => [entry.id, entrySummary(entry)]))),
    search: lazyPart(Object.fromEntries(entries.map((entry) => [entry.id, searchText(entry)]))),
    pages: pages.map((bucket) => lazyPart(bucket)),
  }
}

/** The reference in every language of `site/i18n/`, each read the first time a page of the
 *  reference is shown in it. */
export const REFERENCE_LANGUAGES: Record<string, LazyPart<ReferenceLanguage>> = Object.fromEntries(
  Object.keys(dictionaries).map((code) => [code, lazyPart(referenceIn(code))]),
)
