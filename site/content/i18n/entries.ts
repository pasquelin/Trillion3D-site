import { dictionaryOf, proseOf, wordFor } from './dictionary.ts'
import { translateReference } from '../reference/translate.ts'
import type { ReferenceText } from '../reference/translate.ts'
import type { Locale } from '../locale.ts'
import type { PortalEntry } from '../model.ts'

/** A written entry's words in one language; `values` gives each named word's meaning, in order,
 *  `members` each member row's meaning by its name, where the engine's declaration says none. */
export interface WrittenText {
  title?: string
  summary?: string
  description?: string
  html?: string
  valuesTitle?: string
  values?: string[]
  members?: Record<string, string>
}

/** An entry before its words: what no language changes. Its text is the language's `written`
 *  words, or the generated reference's English under its translation; `valueNames` names the
 *  words of a written table, which the language explains. */
export type EntryFrame = Omit<PortalEntry, 'description'> & {
  description?: string
  valueNames?: string[]
}

/** `frames` in `locale`: each generated entry through its translation in `reference`, when the
 *  language has one, then through the language's written words, and its prose once read
 *  (`loadProse`). */
export const localizeEntries = (
  frames: EntryFrame[],
  locale: Locale,
  reference: Record<string, ReferenceText> = {},
): PortalEntry[] => localizeWith(frames, dictionaryOf(locale).written, proseOf(locale), reference)

/** `frames` through the translation `reference`, then the written words `written` and the prose
 *  `prose` of one language: `localizeEntries` with its language's words given, as a build step
 *  that reads the files itself gives them (`reference.inline.ts`). */
export function localizeWith(
  frames: EntryFrame[],
  written: Record<string, WrittenText | undefined>,
  prose: Record<string, string>,
  reference: Record<string, ReferenceText> = {},
): PortalEntry[] {
  return frames.map(({ valueNames, ...frame }) => {
    const { values, members, ...lines } = written[frame.id] ?? {}
    const text = reference[frame.id]
    const html = wordFor(prose, frame.id)
    const entry = {
      ...translateReference(
        { description: '', ...frame },
        members ? { ...text, members: { ...text?.members, ...members } } : text,
      ),
      ...lines,
      ...(html === undefined ? {} : { html }),
    }
    if (valueNames && values)
      entry.values = valueNames.map((name, at) => ({ name, desc: values[at] }))
    return entry
  })
}

/** `entries` with the prose read since they were made, `prose` being their language's
 *  (`proseOf`): the same array when none is new. */
export function withProse(entries: PortalEntry[], prose: Record<string, string>): PortalEntry[] {
  let changed = false
  const read = entries.map((entry) => {
    const html = wordFor(prose, entry.id)
    if (html === undefined || entry.html === html) return entry
    changed = true
    return { ...entry, html }
  })
  return changed ? read : entries
}
