#!/usr/bin/env node
import { decodeLinkComponent as decode } from '../site/content/uri.ts'
// Zero-dependency Markdown link checker. Walks every *.md file in the repo
// (hidden files included), checks relative links/images/hrefs resolve to a
// real file, and that a fragment into another Markdown file names a real
// heading anchor or an explicit id/name. Runtime routes (/api/...) are
// reported separately, never checked. Same behavior as the retired
// scripts/check-links.py, so `pnpm run check:links` needs no Python.
// With `--site [dir]` it checks the built site instead (`dist/site/` by default, after
// `pnpm run build:docs`): every internal href of every written HTML page must name a file of the
// output, or a folder holding an `index.html` — what a crawler reaching the link gets. A local
// build writes each page's head alone, so its links are checked there; the published build's
// whole pages are checked by the site workflow.
import { repositoryFiles } from '#engine/scripts/git/repository-files.ts'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { SITE_URL } from './docs/pages.ts'

const sdkRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const excludedDirs = new Set(['.git', '.idea', 'node_modules', 'dist', 'target', 'tests/assets'])

type LinkError = [file: string, target: string, reason: 'missing file' | 'missing anchor']
type RuntimeRoute = [file: string, target: string]

interface CheckLinksResult {
  localFileLinks: number
  errors: LinkError[]
  runtimeRoutesNotChecked: RuntimeRoute[]
}

function findMarkdownFiles(root: string): string[] {
  const maintained = repositoryFiles(root)
  if (maintained)
    return maintained.filter((file) => file.endsWith('.md')).map((file) => join(root, file))
  const results: string[] = []
  const walk = (dir: string) => {
    let entries
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      // Name alone is not enough: an exclusion can carry a path (`tests/assets`), and corpus
      // outside the repo must not be traversed under the pretext that it is named `assets`.
      if (excludedDirs.has(entry.name) || excludedDirs.has(relative(root, full))) continue
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile() && entry.name.endsWith('.md')) results.push(full)
    }
  }
  walk(root)
  return results
}

// Strip fenced code blocks (``` or ~~~, 3+ marks) so links inside samples never count.
function prose(text: string): string {
  return text.replace(/^\s*(`{3,}|~{3,}).*?^\s*\1\s*$/gms, '')
}

/** The anchor GitHub gives a Markdown heading. */
export function slug(heading: string): string {
  let s = heading.replace(/<[^>]*>/g, '')
  s = s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
  const lowered = s.toLowerCase()
  let out = ''
  for (const c of lowered)
    if (c === '-' || c === '_' || c === ' ' || /\p{L}|\p{N}/u.test(c)) out += c
  return out.replace(/ /g, '-')
}

function anchors(path: string): Set<string> {
  const s = prose(readFileSync(path, 'utf8'))
  const result = new Set<string>()
  for (const m of s.matchAll(/(?:id|name)=["']([^"']+)/g)) result.add(m[1])
  const counts: Record<string, number> = {}
  for (const m of s.matchAll(/^#{1,6}\s+(.+?)\s*#*$/gm)) {
    const key = slug(m[1])
    const n = counts[key] ?? 0
    counts[key] = n + 1
    result.add(n ? `${key}-${n}` : key)
  }
  return result
}

// Minimal stand-in for urllib.parse.urlsplit on the plain relative/absolute
// paths this checker deals with (scheme and protocol-relative links are
// filtered out by the caller before this runs).
function splitTarget(t: string): { path: string; fragment: string } {
  let path = t,
    fragment = ''
  const hash = path.indexOf('#')
  if (hash !== -1) {
    fragment = path.slice(hash + 1)
    path = path.slice(0, hash)
  }
  const query = path.indexOf('?')
  if (query !== -1) path = path.slice(0, query)
  // `path.ts:42` or `path.ts:42:7`: line and column designate a location inside the file,
  // not another file. Only the path must exist.
  path = path.replace(/(:\d+){1,2}$/, '')
  return { path, fragment }
}

const hasScheme = (t: string): boolean => /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(t)
const exists = (path: string): boolean => {
  try {
    statSync(path)
    return true
  } catch {
    return false
  }
}

/** A relative link, image or href of a maintained Markdown page, resolved to the path it names. */
interface LocalLink {
  file: string
  target: string
  dest: string
  fragment: string
}

/** Every link of the repository's Markdown prose: the local ones resolved, the runtime routes apart. */
export function markdownLinks(root = sdkRoot): { local: LocalLink[]; runtime: RuntimeRoute[] } {
  const local: LocalLink[] = []
  const runtime: RuntimeRoute[] = []
  for (const file of findMarkdownFiles(root)) {
    const s = prose(readFileSync(file, 'utf8'))
    const targets = [
      ...[...s.matchAll(/\]\(\s*(<[^>]+>|[^\s)]+)(?:\s+["'][^\n]*?["'])?\s*\)/g)].map((m) => m[1]),
      ...[...s.matchAll(/^\s*\[[^\]]+\]:\s*(\S+)/gm)].map((m) => m[1]),
      ...[...s.matchAll(/(?:href|src)=["']([^"']+)/g)].map((m) => m[1]),
    ]
    for (let t of targets) {
      t = t.replace(/^[<>]+/, '').replace(/[<>]+$/, '')
      if (hasScheme(t) || t.startsWith('//')) continue
      if (t.startsWith('/api/')) {
        runtime.push([file, t])
        continue
      }
      const { path, fragment } = splitTarget(t)
      const dest = path ? resolve(dirname(file), decode(path)) : file
      local.push({ file, target: t, dest, fragment })
    }
  }
  return { local, runtime }
}

export function checkLinks(root: string): CheckLinksResult {
  const bad: LinkError[] = []
  const { local, runtime } = markdownLinks(root)
  for (const { file, target, dest, fragment } of local) {
    if (!exists(dest)) {
      bad.push([file, target, 'missing file'])
      continue
    }
    if (fragment && extname(dest).toLowerCase() === '.md' && !anchors(dest).has(decode(fragment)))
      bad.push([file, target, 'missing anchor'])
  }
  return { localFileLinks: local.length, errors: bad, runtimeRoutesNotChecked: runtime }
}

type SiteLinkError = [page: string, href: string]

interface CheckSiteLinksResult {
  pages: number
  internalLinks: number
  errors: SiteLinkError[]
}

/** Every HTML file under `dir`, recursively. */
function htmlFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.html'))
    .map((entry) => join(entry.parentPath, entry.name))
}

/** The characters an attribute value escapes, read back. */
const unescapeAttribute = (value: string) =>
  value
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')

/** Every internal href of the HTML pages under `out`, the built site, checked against the files
 *  written there: a path from the root or a relative one, or an absolute address on the site's own
 *  origin. A path names a file, or a folder served by its `index.html`. */
export function checkSiteLinks(out: string, origin = SITE_URL): CheckSiteLinksResult {
  const root = resolve(out)
  const siteOrigin = new URL(origin).origin
  const served = new Map<string, boolean>()
  const isServed = (path: string) => {
    let known = served.get(path)
    if (known === undefined) {
      const file = resolve(root, `.${path}`)
      known =
        (file === root || file.startsWith(root + '/')) &&
        (path.endsWith('/')
          ? exists(join(file, 'index.html'))
          : statSync(file, { throwIfNoEntry: false })?.isDirectory() === false ||
            exists(join(file, 'index.html')))
      served.set(path, known)
    }
    return known
  }
  const pages = htmlFiles(root)
  const errors: SiteLinkError[] = []
  let internalLinks = 0
  for (const file of pages) {
    const address = `/${relative(root, file).split('\\').join('/')}`
    const base = new URL(address, origin)
    for (const [, quoted, bare] of readFileSync(file, 'utf8').matchAll(
      /\shref\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    )) {
      const href = unescapeAttribute((quoted ?? bare).trim())
      if (!href || href.startsWith('#')) continue
      let url: URL
      try {
        url = new URL(href, base)
      } catch {
        errors.push([address, href])
        continue
      }
      if (url.origin !== siteOrigin) continue
      internalLinks++
      if (!isServed(decode(url.pathname))) errors.push([address, href])
    }
  }
  return { pages: pages.length, internalLinks, errors }
}

function main(): void {
  const site = process.argv.indexOf('--site')
  if (site !== -1) {
    const out = process.argv[site + 1] ?? join(sdkRoot, 'dist', 'site')
    const result = checkSiteLinks(out)
    const shown = result.errors.slice(0, 200)
    console.log(
      JSON.stringify({ ...result, errors: shown, errorCount: result.errors.length }, null, 2),
    )
    process.exitCode = result.errors.length ? 1 : 0
    return
  }
  const result = checkLinks(sdkRoot)
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.errors.length ? 1 : 0
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
