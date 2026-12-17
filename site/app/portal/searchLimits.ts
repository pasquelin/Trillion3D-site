import type { Locale } from '../../content/locale.ts'

/** The longest title a search result shows whole, in characters. */
export const TITLE_LENGTH = 60

/** The languages written in Chinese, Japanese or Korean characters, each about two Latin letters
 *  wide in a search result: their descriptions are held to half the length. */
const WIDE_LANGUAGES = new Set(['ja', 'zh', 'ko'])

/** How long a description of `locale` is, in characters: at least `min`, at most `max`, what a
 *  search result shows whole; its own words stop at `cut`, a little before, the frame around them
 *  free to reach `max`. */
export const descriptionBounds = (locale: Locale | string) =>
  WIDE_LANGUAGES.has(locale.split('-')[0])
    ? { min: 50, cut: 80, max: 80 }
    : { min: 120, cut: 155, max: 158 }

/** Characters, as a reader counts them: one per code point, not per UTF-16 unit. */
export const lengthOf = (text: string) => [...text].length

/** A path to one of the engine's source files, `packages/math/src/…/frustum.ts`, `sortWgsl.ts`,
 *  `mathMatrix4*.ts`: a word for its authors, never for a search result. */
export const SOURCE_PATH = /(?:[\w*.-]+\/)*[\w*-]+(?:\.[\w*-]+)*\.(?:ts|tsx|wgsl)\b/u

/** A private member, `WorldListener._life` or `_life`: not part of the public reference. */
export const PRIVATE_MEMBER = /(?:^|[^\w$])_[A-Za-z]\w*/u
