// Writes each page's day of first publication, the `published` of the register of dates
// (`site/content/lastmod.json`), from git: a lesson's the first commit its prose or its chapter
// appears in, an example's the commit that added its page (`site/examples/<id>.html`, followed
// through renames) or, for one served from another page, the first its words appear in, a
// reference entry's the first its translation appears in; the areas' (home, indexes, sandbox),
// the repository's first commit. Every other field, the day a page last changed and its
// fingerprint, is kept. Run once after a register was filled without its history:
// `node scripts/docs/published-dates.ts`.
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { LASTMOD_FILE, registerText } from './pages.ts'
import type { Dated } from './pages.ts'

const ROOT = resolve(import.meta.dirname, '../..')

const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 30 })

/** The commits that touched `file`, oldest first, each with its day. */
const historyOf = (file: string) =>
  git('log', '--reverse', '--format=%H %ad', '--date=short', '--', file)
    .split('\n')
    .filter(Boolean)
    .map((line) => line.split(' ') as [string, string])

/** The day each id `idsOf` reads in `file` first appears in it, walking its history. */
function firstAppearances(file: string, idsOf: (content: unknown) => Iterable<string>) {
  const first = new Map<string, string>()
  for (const [commit, day] of historyOf(file)) {
    let content: unknown
    try {
      content = JSON.parse(git('show', `${commit}:${file}`))
    } catch {
      continue
    }
    for (const id of idsOf(content)) if (!first.has(id)) first.set(id, day)
  }
  return first
}

const keysOf = (value: unknown) =>
  value && typeof value === 'object' ? Object.keys(value as object) : []

/** The day the repository began: the areas' pages, and anything whose start is not found. */
const rootDay = git('log', '--reverse', '--format=%ad', '--date=short').split('\n')[0]

const lessons = firstAppearances('site/i18n/en.json', (words) => {
  const { written, course } = words as { written?: unknown; course?: { chapters?: unknown } }
  return [...keysOf(written), ...keysOf(course?.chapters)]
})
const exampleWords = firstAppearances('site/examples/i18n/en.json', keysOf)
const reference = firstAppearances('site/content/reference/api.fr.json', keysOf)

/** The day the page of the example `id` was added, followed through renames, when it has one. */
const exampleFiles = new Map<string, string | undefined>()
function exampleDay(id: string) {
  if (!exampleFiles.has(id)) {
    const file = `site/examples/${id}.html`
    const days = existsSync(resolve(ROOT, file))
      ? git('log', '--follow', '--diff-filter=A', '--format=%ad', '--date=short', '--', file)
          .split('\n')
          .filter(Boolean)
      : []
    exampleFiles.set(id, days.at(-1) ?? exampleWords.get(id))
  }
  return exampleFiles.get(id)
}

/** The day an entry of each dated area first appeared, by its id. */
const FIRST_DAY: Record<string, (id: string) => string | undefined> = {
  learn: (id) => lessons.get(id),
  examples: exampleDay,
  api: (id) => reference.get(id),
}

/** The day the page at `href` first appeared. */
function publishedOf(href: string): string {
  const [, , area, raw] = href.split('/')
  return (raw && FIRST_DAY[area]?.(decodeURIComponent(raw))) || rootDay
}

const register = JSON.parse(readFileSync(LASTMOD_FILE, 'utf8')) as Record<string, Dated>
for (const [href, dated] of Object.entries(register)) {
  const day = publishedOf(href)
  // A page is never published after it last changed.
  dated.published = day < dated.date ? day : dated.date
}
writeFileSync(LASTMOD_FILE, registerText(register))
const days = Object.values(register).map(({ published }) => published)
console.log(
  `${days.length} pages dated, first published from ${days.reduce((a, b) => (a < b ? a : b))} to ${days.reduce((a, b) => (a > b ? a : b))}.`,
)
