// The few places of the site that `check:names` (`scripts/check-names.ts`) allows to name another
// engine, editor or library, each with why: files and folders in the engine's own form (`ALLOWED`,
// read by the engine's `allow`), and the values of the translated dictionaries by their path of
// keys (`ALLOWED_KEYS`), since one dictionary holds many pages and a whole file would let a
// citation pass anywhere in it. The terms are the engine's (`own-names-terms.ts`).
import { LICENCE_IDS, type allow } from '#engine/scripts/check/own-names-allowed.ts'
import { THREE_JS, UNITY } from '#engine/scripts/check/own-names-terms.ts'

/** A place in the engine's form: a file (`file`) or the paths a prefix opens (`under`), the lines
 *  of it that may (`line`), and the only terms it lets through (`terms`). */
type Allowed = Parameters<typeof allow>[1][number]

/** Values of a dictionary allowed to name a term: the dictionary's folder (`dictionary`, its files
 *  `<lang>.json`), the key paths (`key`, a pattern without the `g` flag on paths such as
 *  `navigate-as-in-your-editor.banner`, an array's item by its index), the languages (all when
 *  none; when named, each must use it) and the only terms it lets through. An entry is used in a
 *  language when any key it covers holds one of its terms there, so it covers several keys only
 *  when they hold the term in the same languages. */
export type AllowedKey = {
  dictionary: string
  key: RegExp
  languages?: readonly string[]
  terms: readonly string[]
}

const PORTAL = 'site/i18n'
const EXAMPLES = 'site/examples/i18n'
const PROMPTS = 'site/content/prompts'

export const ALLOWED: readonly Allowed[] = [
  // The guide that moves a scene library's program to ours: its sample program and its page.
  { under: 'site/content/migration/', terms: [THREE_JS] },
  { under: 'site/app/migration/', terms: [THREE_JS] },
  // The check that the lessons do not use that library's API names it to refuse it, as its test.
  { under: 'scripts/check-docs-three.', terms: [THREE_JS] },
  // A camera's mouse schemes named after the editors they copy: the owner's decision that such
  // presets keep their names.
  { file: 'site/examples/navigate-as-in-your-editor.html', terms: ['Unreal'] },
  // The files of other tools the compiler reads as formats: the example that loads one of each,
  // the scripts that write those files, the folder of that project and the credits naming it.
  { file: 'site/examples/a-rocket-from-five-tools.html', terms: [UNITY] },
  { file: 'scripts/docs/examples/interchange.ts', terms: [UNITY] },
  { file: 'scripts/docs/examples/interchange-text.ts', terms: [UNITY] },
  { file: 'scripts/docs/examples/code-scenes.ts', line: /a Unity project/, terms: [UNITY] },
  { file: 'site/assets/examples/interchange-unity', terms: [UNITY] },
  { file: 'site/assets/examples/CREDITS.md', line: /interchange-unity/, terms: [UNITY] },
  // A licence's own identifier, which names its vendor: the audit must read it as written.
  { file: 'docs/ASSET_LICENSE_AUDIT.md', line: LICENCE_IDS, terms: [UNITY, 'Epic'] },
  // Chess: the piece, no engine's word.
  { under: 'scripts/docs/examples/chess-', terms: ['pawn'] },
  { file: 'site/examples/a-game-board-seen-from-above.html', terms: ['pawn'] },
  { file: 'site/examples/navigate-as-in-your-editor.html', terms: ['pawn'] },
]

export const ALLOWED_KEYS: readonly AllowedKey[] = [
  // The migration guide's title and description.
  {
    dictionary: PORTAL,
    key: /^written\.three-migration\.(?:title|description)$/,
    terms: [THREE_JS],
  },
  // The compiler's page lists the marketplaces whose files it takes and the formats it reads.
  { dictionary: PORTAL, key: /^written\.compiler-input-formats\.html$/, terms: [UNITY] },
  // The editors' mouse schemes of the navigation example: its words and its prompt.
  { dictionary: EXAMPLES, key: /^navigate-as-in-your-editor\./, terms: ['Unreal'] },
  { dictionary: PROMPTS, key: /^navigate-as-in-your-editor$/, terms: ['Unreal'] },
  // The example that loads one file of each tool: its words and its prompt.
  { dictionary: EXAMPLES, key: /^a-rocket-from-five-tools\./, terms: [UNITY] },
  { dictionary: PROMPTS, key: /^a-rocket-from-five-tools$/, terms: [UNITY] },
  // Chess, in the English prompts of the two examples that set a board.
  {
    dictionary: PROMPTS,
    key: /^(?:a-game-board-seen-from-above|navigate-as-in-your-editor)$/,
    languages: ['en'],
    terms: ['pawn'],
  },
  // The photometric unit, spelt so in German, Indonesian and Italian.
  {
    dictionary: PORTAL,
    key: /^written\.declared-lights\.html$/,
    languages: ['de'],
    terms: ['Lumen'],
  },
  {
    dictionary: EXAMPLES,
    key: /^light-in-real-units\./,
    languages: ['de', 'id', 'it'],
    terms: ['Lumen'],
  },
  {
    dictionary: PROMPTS,
    key: /^light-in-real-units$/,
    languages: ['de', 'id', 'it'],
    terms: ['Lumen'],
  },
  { dictionary: PROMPTS, key: /^a-lamp-with-a-profile$/, languages: ['de'], terms: ['Lumen'] },
]
