import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { onProse, proseOf } from '../../content/i18n/dictionary.ts'
import { withProse } from '../../content/i18n/entries.ts'
import type { Locale } from '../../content/locale.ts'
import type { PortalEntry } from '../../content/model.ts'
import { loadReference, onReference, referenceOf } from '../portal/reference.ts'
import { writtenEntries } from '../portal/written.ts'

/**
 * The entries in `locale`: the written ones, then, in the API area (`wanted`), the reference's once
 * its names are read — each page of it read whole, every other entry by its name (`referenceOf`). A route reads what its page
 * draws before it is shown (`loadRoute`): a lesson's prose, the reference's names and its entry.
 * The API area reads the names itself when no route did. `every`: every entry of `locale`,
 * whole, that the build draws a page of the reference from.
 */
export function useEntries(locale: Locale, wanted: boolean, every?: PortalEntry[]) {
  const proseNow = () => proseOf(locale)
  const prose = useSyncExternalStore(onProse, proseNow, proseNow)
  const referenceNow = () => referenceOf(locale)
  const reference = useSyncExternalStore(onReference, referenceNow, referenceNow)
  const written = useMemo(() => withProse(writtenEntries(locale), prose), [locale, prose])
  const [start] = useState(() => every && { locale, entries: every })
  const whole = start?.locale === locale ? start.entries : undefined
  // A reference that could not be read ends the wait on the written entries, never a spinner.
  const [failed, setFailed] = useState<Locale | null>(null)
  useEffect(() => {
    if (!wanted || whole || reference) return
    let live = true
    void loadReference(locale).then((read) => {
      if (live && !read) setFailed(locale)
    })
    return () => {
      live = false
    }
  }, [wanted, whole, reference, locale])
  const entries = useMemo(() => {
    if (whole) return withProse(whole, prose)
    // Only a page of the reference draws them: another page is the same whatever was read.
    return wanted && reference ? [...written, ...reference] : written
  }, [whole, prose, wanted, reference, written])
  return { entries, complete: Boolean(whole || reference) || failed === locale }
}
