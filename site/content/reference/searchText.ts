import type { PortalEntry } from '../model.ts'

/** What the site search reads of an entry beyond its title: its id, signature, text and module. */
export const searchText = (entry: PortalEntry) =>
  [entry.id, entry.signature, entry.description, entry.module].filter(Boolean).join(' ')
