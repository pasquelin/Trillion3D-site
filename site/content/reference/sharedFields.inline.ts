import { readFileSync } from 'node:fs'
import type { PortalEntry } from '../model.ts'
import { sharedFields } from './sharedFields.ts'

/** The parameters each entry's page folds (`sharedFields`), read when the portal is built. */
export const FOLDED_FIELDS = sharedFields(
  JSON.parse(readFileSync(new URL('./api.json', import.meta.url), 'utf8')) as PortalEntry[],
)
