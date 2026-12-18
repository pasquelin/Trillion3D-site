import { useEffect, useMemo, useState } from 'react'
import type { Locale } from '../../content/locale.ts'
import type { PortalEntry } from '../../content/model.ts'
import { loadSearch } from '../portal/reference.ts'
import { searchIndex } from '../portal/searchIndex.ts'

type SearchRead = Awaited<ReturnType<typeof loadSearch>>

/** What `loadSearch` gave in each language: a search opened again starts from it, never from the
 *  page's entries alone. */
const searched = new Map<Locale, SearchRead>()

/** What the site search reads in `locale`: `entries`, the page's, at once, then every entry of the
 *  reference with its text, read when the search first opens in it (`loadSearch`). */
export function useSearchIndex(entries: PortalEntry[], locale: Locale) {
  const [, setRead] = useState<SearchRead>()
  const read = searched.get(locale)
  useEffect(() => {
    if (searched.has(locale)) return
    let live = true
    // Not read (a chunk gone with a deploy, the network): the search keeps the page's entries.
    void loadSearch(locale).then(
      (search) => {
        searched.set(locale, search)
        if (live) setRead(search)
      },
      () => undefined,
    )
    return () => {
      live = false
    }
  }, [locale])
  return useMemo(() => {
    if (!read) return searchIndex(entries, locale)
    const named = new Set(read.entries.map(({ id }) => id))
    return searchIndex(
      [...entries.filter(({ id }) => !named.has(id)), ...read.entries],
      locale,
      read.texts,
    )
  }, [entries, locale, read])
}
