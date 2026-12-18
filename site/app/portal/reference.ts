import { DEFAULT_LANGUAGE, isLanguage, loadWords, wordFor } from '../../content/i18n/dictionary.ts'
import type { Locale } from '../../content/locale.ts'
import type { PortalEntry } from '../../content/model.ts'
import { bucketOf } from '../../content/reference/bucket.ts'
import type { ReferenceLanguage, ReferenceName } from '../../content/reference/reference.inline.ts'
import { once } from '../../content/once.ts'
import { canonicalEntryId } from './entryLinks.ts'
import { writtenEntries } from './written.ts'

/** Every read under way or done, by what it reads: `<language>`, `<language>/names`… */
const reading = new Map<string, Promise<unknown>>()

/** What `load` gives for `key`, asked for once (`once`, over `reading`). */
const onceRead = <T>(key: string, load: () => Promise<T>) => once(reading, key, load) as Promise<T>

/** What a language's reference holds once read: its names, its leads, and the pages read. */
interface Read {
  names: ReferenceName[]
  leads?: Record<string, string>
  pages: Record<string, PortalEntry>
}

const reads: Record<Locale, Read> = {}
/** Each language's entries of the reference as a page draws them: a new array at each read. */
const snapshots: Record<Locale, PortalEntry[]> = {}
const listeners = new Set<() => void>()

/** The language whose reference `locale` reads: an unknown one reads English's. */
const codeOf = (locale: Locale) => (isLanguage(locale) ? locale : DEFAULT_LANGUAGE)

/** The reference in `code`, its pieces still to read. The languages' index is read with the first
 *  page of the reference: a page of another area, and a script, never read it. */
const languageOf = (code: Locale): Promise<ReferenceLanguage> =>
  onceRead(code, async () => {
    const { REFERENCE_LANGUAGES } = await import('../../content/reference/reference.inline.ts')
    return (await REFERENCE_LANGUAGES[code]()).default
  })

/** `name` as an entry: what a page draws of an entry that is not its own — its name, its link and,
 *  once read, its first line. */
const nameEntry = (name: ReferenceName, leads?: Record<string, string>): PortalEntry => ({
  ...name,
  description: '',
  ...(leads ? { summary: leads[name.id] } : {}),
})

/** Draws the entries of `code` anew from what is read, and says so. */
function publish(code: Locale) {
  const { names, leads, pages } = reads[code]
  snapshots[code] = names.map((name) => pages[name.id] ?? nameEntry(name, leads))
  for (const listener of listeners) listener()
}

/** The entries of the reference in `locale` that `loadReference` has read, in the reference's
 *  order: each page read whole, every other entry by its name; none before its names are read.
 *  The same array until the next read. */
export const referenceOf = (locale: Locale): PortalEntry[] | undefined => snapshots[codeOf(locale)]

/** Calls `listener` after each read of the reference; returns what stops it. */
export function onReference(listener: () => void) {
  listeners.add(listener)
  return () => void listeners.delete(listener)
}

/** Reads the names of the reference in `code`, once. */
async function loadNames(code: Locale): Promise<Read> {
  await onceRead(`${code}/names`, async () => {
    const names = (await (await languageOf(code)).names()).default
    reads[code] ??= { names, pages: {} }
    publish(code)
  })
  return reads[code]
}

/** The ids of a language's reference, as a set, built once per read of its names. */
const namedSets = new WeakMap<ReferenceName[], Set<string>>()
function namedIn({ names }: Read): Set<string> {
  let named = namedSets.get(names)
  if (!named) namedSets.set(names, (named = new Set(names.map((name) => name.id))))
  return named
}

/** `id` as an address carries it, decoded; as it is when it does not decode. */
function decoded(id: string) {
  try {
    return decodeURIComponent(id)
  } catch {
    return id
  }
}

/**
 * Reads what a page of the reference in `locale` draws: every entry's name, and the page `id`
 * names whole — the entry it names, or the one an alias of it leads to (`canonicalEntryId`) —, or
 * every entry's first line on the index (`id` empty). Whether all of it was read: a page drawn
 * without it would miss its text.
 */
export async function loadReference(locale: Locale, id?: string): Promise<boolean> {
  const code = codeOf(locale)
  try {
    // An alias is looked for among the written entries too, in the page's words.
    const [read] = await Promise.all([loadNames(code), loadWords(locale)])
    if (id === '') {
      await onceRead(`${code}/leads`, async () => {
        read.leads = (await (await languageOf(code)).leads()).default
        publish(code)
      })
    } else if (id !== undefined) {
      const named = namedIn(read)
      let page = decoded(id)
      // An entry's own id, nearly every page's: no alias to look for.
      if (!named.has(page)) {
        const entries = [...writtenEntries(locale), ...read.names.map((name) => nameEntry(name))]
        page = canonicalEntryId(entries, id)
      }
      if (named.has(page)) await loadPage(code, page)
    }
    return true
  } catch {
    return false
  }
}

/** Reads the page of the entry `id` of the reference in `code`, once; `publishes` false leaves the
 *  entries to be drawn anew by the caller, once every page it reads is in. */
async function loadPage(code: Locale, id: string, publishes = true) {
  const bucket = bucketOf(id)
  const pages = await onceRead(
    `${code}/pages/${bucket}`,
    async () => (await (await languageOf(code)).pages[bucket]()).default,
  )
  await onceRead(`${code}/page/${id}`, async () => {
    const read = wordFor(pages, id)
    if (!read) return
    reads[code].pages[id] = (await read()).default
    if (publishes) publish(code)
  })
}

/** What the site search reads of the reference in `locale`: its entries by name, and each entry's
 *  text beyond its title by id. */
export async function loadSearch(locale: Locale) {
  const code = codeOf(locale)
  const [read, texts] = await Promise.all([
    loadNames(code),
    onceRead(`${code}/search`, async () => (await (await languageOf(code)).search()).default),
  ])
  return { entries: read.names.map((name) => nameEntry(name)), texts }
}

/** Every entry in `locale` whole: the written ones, then every page of the reference, in its
 *  order — what the build draws the pages of a language from (`scripts/docs/pages.ts`). */
export async function loadEntries(locale: Locale): Promise<PortalEntry[]> {
  const code = codeOf(locale)
  const [read] = await Promise.all([loadNames(code), loadWords(locale)])
  await Promise.all(read.names.map(({ id }) => loadPage(code, id, false)))
  publish(code)
  return [...writtenEntries(locale), ...read.names.map(({ id }) => read.pages[id])]
}
