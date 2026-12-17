import { readJsonFolder } from '../../content/i18n/jsonFolder.ts'

/** The languages written right to left, by code: those whose dictionary of `site/i18n/` says so in
 *  its `meta.rtl`, the flag the portal mirrors its pages by. The examples' documents mirror in them
 *  (`words.ts`). The runtime build runs this module and bundles only this list
 *  (`scripts/docs/inline-modules.ts`), not the dictionaries. */
export const RIGHT_TO_LEFT: string[] = Object.entries(
  readJsonFolder<{ meta: { rtl: boolean } }>(
    new URL('../../i18n/', import.meta.url),
    /^(.+)\.json$/,
  ),
).flatMap(([code, { meta }]) => (meta.rtl ? [code] : []))
