// `pnpm run check:names`: the site speaks the engine's words. No text of it names another engine,
// editor or library, nor the names another engine gives its systems, outside the few places that
// must (`check-names-allowed.ts`, each with why). The terms and the scanner are the engine's
// (`check:own-names`, `.engine/scripts/check/check-own-names.ts`), read over:
// - every tracked or new file's and folder's path, on line 0;
// - the content of the site's text files: those of a text extension (`CONTENT`) and those with
//   none (the git hooks, `LICENSE`, the dotfiles), a content holding a NUL byte being a binary
//   and skipped, as the engine does; in a translated dictionary (`DICTIONARIES`),
//   each key and string value on its own, a hit carrying the path of keys it stands at;
// - the content of the `.t3dworld` files under the scenes' `source/` folders: JSON in the engine's
//   own format, its text, read like the site's.
// The other source assets and the binaries (models, images, light profiles, machine files…) are
// other tools' files, not the site's text: only their paths are read. Left out too: `pnpm-lock.yaml`,
// whose integrity hashes are no text, and the gate's own files, which spell the terms to allow
// them. One term of the engine's is not counted: "the reference", the site's own word (its API
// reference, a reference image, a reference body); the engine still counts the editor or engine
// cited under it ("reference editor", "reference engine").
// No baseline: every hit not allowed fails, and so does an allowed place that allows nothing.
import { readFileSync } from 'node:fs'
import { basename, dirname, extname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ROOT } from './engine.ts'
import { repositoryFiles } from '#engine/scripts/git/repository-files.ts'
import { ownNameHits, pathHits } from '#engine/scripts/check/check-own-names.ts'
import { allow } from '#engine/scripts/check/own-names-allowed.ts'
import type { Hit } from '#engine/scripts/check/own-names-hits.ts'
import { ALLOWED, ALLOWED_KEYS, type AllowedKey } from './check-names-allowed.ts'

/** A hit; in a dictionary, with the path of keys of the value it stands in. */
type SiteHit = Hit & { key?: string }
/** A dictionary's hit. */
type KeyedHit = Hit & { key: string }

/** The engine's term the site does not count, in its paths and its texts: its own word. */
const OWN_WORD = 'the reference'
const counted = (hits: readonly Hit[]) => hits.filter((hit) => hit.term !== OWN_WORD)

/** The text extensions read; a file with no extension (a dotfile's name has none) is read too. */
const CONTENT = /\.(?:[cm]?[jt]sx?|html|css|json|md|txt|ya?ml|svg|sh|t3dworld)$/
const isText = (file: string) => CONTENT.test(file) || extname(file) === ''
/** The lock file, and the gate's own files. */
const LEFT_OUT = new Set([
  'pnpm-lock.yaml',
  'scripts/check-names.ts',
  'scripts/check-names.test.ts',
  'scripts/check-names-allowed.ts',
])
/** The folders of the translated dictionaries, one `<lang>.json` a language. */
const DICTIONARIES = new Set(['site/i18n', 'site/examples/i18n', 'site/content/prompts'])
const isDictionary = (file: string) => DICTIONARIES.has(dirname(file)) && file.endsWith('.json')

/** A content holding a NUL byte: a binary, not read as text (the engine's own test). */
const isBinary = (text: string) => text.includes('\0')

/** Every counted term of `text`, the content of `file`, in order, each with its line; none in a
 *  binary. */
export const siteNameHits = (file: string, text: string): Hit[] =>
  isBinary(text) ? [] : counted(ownNameHits(file, text))

/** The index of the quote that closes the JSON string opened at `open`. */
function closingQuote(source: string, open: number) {
  let at = open + 1
  while (at < source.length && source[at] !== '"') at += source[at] === '\\' ? 2 : 1
  return at
}

/** Each key and string value of `source`, a JSON text, with its line and the path of keys it
 *  stands at, joined by `.` (an array's item by its index; a key at its own value's path). A key
 *  that holds a dot cannot be told from a nested path. */
export function jsonStrings(source: string): { key: string; line: number; text: string }[] {
  const strings: { key: string; line: number; text: string }[] = []
  const path: (string | number)[] = []
  let line = 1
  let keyNext = false
  for (let at = 0; at < source.length; at++) {
    const char = source[at]
    if (char === '\n') line++
    else if (char === '{' || char === '[') {
      path.push(char === '{' ? '' : 0)
      keyNext = char === '{'
    } else if (char === '}' || char === ']') {
      path.pop()
      keyNext = false
    } else if (char === ',') {
      const last = path.at(-1)
      if (typeof last === 'number') path[path.length - 1] = last + 1
      else keyNext = true
    } else if (char === '"') {
      const end = closingQuote(source, at)
      // A string with no escape is its own text; only an escaped one is parsed.
      const raw = source.slice(at + 1, end)
      const text = raw.includes('\\') ? (JSON.parse(`"${raw}"`) as string) : raw
      if (keyNext) path[path.length - 1] = text
      strings.push({ key: path.join('.'), line, text })
      keyNext = false
      at = end
    }
  }
  return strings
}

/** The counted terms of a dictionary, `file` holding `source`: each key and value read on its own,
 *  each hit on the value's line and with its path of keys; none in a binary. */
export function dictionaryHits(file: string, source: string): KeyedHit[] {
  if (isBinary(source)) return []
  return jsonStrings(source).flatMap(({ key, line, text }) =>
    counted(ownNameHits(file, text)).map((hit) => ({ ...hit, line, key })),
  )
}

/** An allowed value of a dictionary as a report names it: its files (`languages`, all when none),
 *  then its key. */
function keyPlace({ dictionary, key }: AllowedKey, languages?: readonly string[]) {
  const files = languages ? `{${languages.join(',')}}` : '*'
  return `${dictionary}/${files}.json, key ${key}`
}

/** The dictionary hits of `hits` no entry of `allowed` lets through, and the entries that let
 *  none, described: an entry with languages by each language that uses it not. */
function allowKeys(hits: readonly KeyedHit[], allowed: readonly AllowedKey[]) {
  const used = new Map<AllowedKey, Set<string>>()
  const kept = hits.filter((hit) => {
    const language = basename(hit.file, '.json')
    const entry = allowed.find(
      (place) =>
        dirname(hit.file) === place.dictionary &&
        (!place.languages || place.languages.includes(language)) &&
        place.key.test(hit.key) &&
        place.terms.includes(hit.term),
    )
    if (entry) used.set(entry, (used.get(entry) ?? new Set<string>()).add(language))
    return !entry
  })
  const unused = allowed.flatMap((entry) => {
    const languages = used.get(entry)
    if (!entry.languages) return languages ? [] : [keyPlace(entry)]
    const idle = entry.languages.filter((language) => !languages?.has(language))
    return idle.length ? [keyPlace(entry, idle)] : []
  })
  return { kept, unused }
}

const isKeyed = (hit: SiteHit): hit is KeyedHit => hit.key !== undefined

/** The hits none of the allowed places lets through, and each allowed place that lets none,
 *  described. */
export function namesReport(
  hits: readonly SiteHit[],
  allowed: Parameters<typeof allow>[1] = ALLOWED,
  keys: readonly AllowedKey[] = ALLOWED_KEYS,
) {
  const placedHits = allow(
    hits.filter((hit) => !isKeyed(hit)),
    allowed,
  )
  const keyed = allowKeys(hits.filter(isKeyed), keys)
  const kept: SiteHit[] = [...placedHits.kept, ...keyed.kept]
  const unused = [
    ...placedHits.unused.map((entry) => ('file' in entry ? entry.file : `${entry.under}…`)),
    ...keyed.unused,
  ]
  return { kept, unused }
}

/** Every counted term of the site under `root`: its paths, then its text files. */
function siteHits(root: string): SiteHit[] {
  const files = repositoryFiles(root)
  if (!files) throw new Error('Not a Git repository.')
  const hits: SiteHit[] = counted(pathHits(files))
  for (const file of files) {
    if (!isText(file) || LEFT_OUT.has(file)) continue
    const text = readFileSync(join(root, file), 'utf8')
    const found = isDictionary(file) ? dictionaryHits(file, text) : siteNameHits(file, text)
    for (const hit of found) hits.push(hit)
  }
  return hits
}

function main() {
  const { kept, unused } = namesReport(siteHits(ROOT))
  for (const { file, line, key, term, context } of kept) {
    const where = key === undefined ? `${file}:${line}` : `${file}:${line} (${key})`
    console.error(`${where}: \`${term}\`: ${context}`)
  }
  if (kept.length)
    console.error(
      `${kept.length} names of another engine, editor or library: name each thing in the engine's own words, or add its place to the allowed list (scripts/check-names-allowed.ts) with why.`,
    )
  for (const place of unused)
    console.error(
      `${place}: in the allowed list (scripts/check-names-allowed.ts), it allows no name any more: take its entry out.`,
    )
  if (kept.length || unused.length) process.exitCode = 1
  else console.log('No name of another engine, editor or library.')
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
