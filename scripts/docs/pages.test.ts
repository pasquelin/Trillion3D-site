// The pages the build writes for readers, search engines and social networks (`pages.ts`): every
// address of every language, each head complete, the sitemaps naming exactly the pages indexed,
// each with the day its content last changed.
import assert from 'node:assert/strict'
import { existsSync, statSync } from 'node:fs'
import { mkdir, mkdtemp, readdir, readFile, rm, utimes, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import test from 'node:test'
import { runInNewContext } from 'node:vm'
import type { Metafile } from 'esbuild'
import {
  contentHash,
  datedOf,
  frameModules,
  isThin,
  LASTMOD_FILE,
  metaFaults,
  registerText,
  runtimeModules,
  SITE_URL,
  sitemapOf,
  writePages,
} from './pages.ts'
import { portalPreload } from './build-portal.ts'
import { loadReactComponents } from './render-react.ts'
import { LANGUAGES } from '../../site/content/i18n/dictionary.ts'
import type { PortalEntry } from '../../site/content/model.ts'

const register = existsSync(LASTMOD_FILE) ? statSync(LASTMOD_FILE).mtimeMs : undefined
const out = await mkdtemp(join(tmpdir(), 'trillion3d-pages-'))
test.after(() => rm(out, { recursive: true, force: true }))
// Every page is written before the words of a search result are judged: the other tests read
// them whatever that judgement says.
const failure = await writePages(out, false).then(
  () => undefined,
  (error: Error) => error,
)
const read = (path: string) => readFile(join(out, path), 'utf8')

/** Every page file written, by its address. */
async function addresses(folder = out): Promise<string[]> {
  const found: string[] = []
  for (const entry of await readdir(folder, { withFileTypes: true })) {
    const path = join(folder, entry.name)
    if (entry.isDirectory()) found.push(...(await addresses(path)))
    else if (entry.name === 'index.html')
      found.push(`/${relative(out, folder)}/`.replace('//', '/'))
  }
  return found
}

const attribute = (html: string, pattern: RegExp) => pattern.exec(html)?.[1]
/** The structured data's nodes of a page. */
const graphOf = (html: string): Record<string, unknown>[] =>
  JSON.parse(attribute(html, /<script type="application\/ld\+json">(.*?)<\/script>/)!)['@graph']
const typesOf = (html: string) => graphOf(html).map((node) => node['@type'])

test('every indexed page has a short title and a description of a search result, its own', () => {
  // Fails while the words of `site/i18n/*` and `meta.ts` break the rules: the message names them.
  assert.equal(failure?.message.split('\n').slice(0, 40).join('\n'), undefined)
})

test('the home is the root, with everything a search engine and a social network read', async () => {
  const html = await read('index.html')
  assert.match(html, /<html lang="en" dir="ltr"/)
  assert.match(html, /<title>Trillion3D — [^<]*WebGPU[^<]*<\/title>/)
  assert.equal(attribute(html, /<link rel="canonical" href="([^"]+)"/), `${SITE_URL}/`)
  assert.ok((attribute(html, /name="description" content="([^"]+)"/) ?? '').length > 80)
  for (const { code, hreflang } of LANGUAGES)
    assert.ok(
      html.includes(
        `hreflang="${hreflang}" href="${SITE_URL}${code === 'en' ? '/' : `/${code}/`}"`,
      ),
      code,
    )
  assert.ok(html.includes(`hreflang="x-default" href="${SITE_URL}/"`))
  for (const tag of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'og:url'])
    assert.match(html, new RegExp(`property="${tag}" content="[^"]+"`), tag)
  assert.match(html, /name="twitter:card" content="summary_large_image"/)
  assert.match(
    html,
    /name="google-site-verification" content="8APyLu4uZCdr8eCbgAxMeR-VIzHgOegXcSaiC4cXOoE"/,
  )
  assert.match(html, /<link rel="modulepreload" href="\/runtime\/portal.js" \/>/)
  assert.deepEqual(typesOf(html), ['Organization', 'WebSite', 'SoftwareSourceCode', 'WebPage'])
})

test('the root sends a reader who picked another language by hand to its home, no one else', async () => {
  const script = attribute(await read('index.html'), /<script>(try\{var l=[^<]*)<\/script>/)
  assert.ok(script, 'the root runs the choice of language in its head')
  const replaced = (saved: string | null) => {
    let to: string | undefined
    const location = { search: '?a=1', hash: '#b', replace: (href: string) => (to = href) }
    const page = { style: { display: '' } }
    const getItem = (key: string) => (key === 'trillion3d.chosenLanguage' ? saved : 'fr')
    runInNewContext(script, {
      localStorage: { getItem },
      location,
      document: { documentElement: page },
    })
    // Sent away, the English page is hidden meanwhile; kept, it shows.
    assert.equal(page.style.display, to ? 'none' : '')
    return to
  }
  assert.equal(replaced('fr'), '/fr/?a=1#b')
  assert.equal(replaced(null), undefined)
  assert.equal(replaced('en'), undefined)
  assert.equal(replaced('xx'), undefined)
  // Only the root: an address that names its language keeps it.
  assert.doesNotMatch(await read('fr/index.html'), /try\{var l=/)
})

test('a link that picks a language keeps it as it is followed, on every page', async () => {
  const html = await read('fr/learn/create-a-world/index.html')
  const script = attribute(html, /<script>(\(function\(\)\{function k[^<]*)<\/script>/)
  assert.ok(script, 'every page keeps the language a link picks')
  const kept = new Map<string, string>()
  const listeners: ((event: unknown) => void)[] = []
  runInNewContext(script, {
    localStorage: { setItem: (key: string, value: string) => kept.set(key, value) },
    addEventListener: (_: string, listener: (event: unknown) => void) => listeners.push(listener),
  })
  const link = (chosen: string | null) => ({
    target: { closest: () => (chosen ? { getAttribute: () => chosen } : null) },
  })
  for (const listener of listeners) listener(link(null))
  assert.equal(kept.size, 0)
  listeners[0](link('fr'))
  assert.equal(kept.get('trillion3d.chosenLanguage'), 'fr')
})

test('the site and the engine are the same nodes on every home, in English, with no rating', async () => {
  const homes = await Promise.all(
    LANGUAGES.map(({ code }) => read(code === 'en' ? 'index.html' : `${code}/index.html`)),
  )
  const shared = homes.map((html) =>
    JSON.stringify(graphOf(html).filter((node) => node['@type'] !== 'WebPage')),
  )
  assert.equal(new Set(shared).size, 1)
  const [organization, website, engine] = graphOf(homes[0])
  assert.deepEqual(organization.logo, {
    '@type': 'ImageObject',
    '@id': `${SITE_URL}/#logo`,
    url: `${SITE_URL}/assets/brand/logo-512.png`,
    contentUrl: `${SITE_URL}/assets/brand/logo-512.png`,
    width: 512,
    height: 512,
    caption: 'Trillion3D',
  })
  assert.equal(website['@id'], `${SITE_URL}/#website`)
  assert.equal(engine['@id'], `${SITE_URL}/#source`)
  assert.equal(engine.codeRepository, 'https://github.com/pasquelin/Trillion3D')
  assert.equal(engine.programmingLanguage, 'TypeScript')
  assert.equal(engine.runtimePlatform, 'WebGPU')
  // Free for non-commercial use only (its license): no price is declared.
  assert.equal(engine.offers, undefined)
  assert.equal(engine.license, 'https://polyformproject.org/licenses/noncommercial/1.0.0')
  // The engine is the author's, the same person as on the author's own site.
  const author = { '@id': 'https://www.pasquelin.com/#person' }
  assert.equal((organization.founder as { '@id': string })['@id'], author['@id'])
  assert.deepEqual(
    [engine.author, engine.creator, engine.copyrightHolder],
    [author, author, author],
  )
  for (const html of homes) assert.doesNotMatch(html, /aggregateRating|"review"/)
  // The logo is the file the site serves, square, at the size it says.
  const logo = await readFile(join(import.meta.dirname, '../../site/assets/brand/logo-512.png'))
  assert.deepEqual([logo.readUInt32BE(16), logo.readUInt32BE(20)], [512, 512])
})

test('every page of a language names its own address and its other languages', async () => {
  const html = await read('fr/learn/create-a-world/index.html')
  assert.match(html, /<html lang="fr" dir="ltr"/)
  const url = `${SITE_URL}/fr/learn/create-a-world/`
  assert.equal(attribute(html, /<link rel="canonical" href="([^"]+)"/), url)
  assert.ok(html.includes(`hreflang="ar" href="${SITE_URL}/ar/learn/create-a-world/"`))
  assert.match(await read('ar/examples/a-first-world/index.html'), /<html lang="ar" dir="rtl"/)
  // A lesson that shows an example shares that example's render.
  assert.ok(html.includes(`content="${SITE_URL}/assets/examples/thumbnails/a-first-world.png"`))
  // The page, its article and its trail, each named, the organisation beside them, dated.
  const graph = graphOf(html)
  assert.deepEqual(
    graph.map((node) => [node['@type'], node['@id']]),
    [
      ['Organization', `${SITE_URL}/#organization`],
      ['WebPage', `${url}#webpage`],
      ['TechArticle', `${url}#article`],
      ['BreadcrumbList', `${url}#breadcrumb`],
    ],
  )
  const [, page, article] = graph
  assert.deepEqual(page.breadcrumb, { '@id': `${url}#breadcrumb` })
  assert.deepEqual(article.mainEntityOfPage, { '@id': `${url}#webpage` })
  for (const node of [page, article])
    for (const field of ['datePublished', 'dateModified'])
      assert.match(String(node[field]), /^\d{4}-\d{2}-\d{2}$/, field)
  // An example shares its own render, described in its language, and is the code it runs.
  const example = await read('de/examples/a-first-world/index.html')
  assert.ok(example.includes(`content="${SITE_URL}/assets/examples/thumbnails/a-first-world.png"`))
  const code = graphOf(example).find((node) => node['@type'] === 'SoftwareSourceCode')!
  assert.equal(code.codeSampleType, 'full solution')
  assert.deepEqual(code.isBasedOn, { '@id': `${SITE_URL}/#source` })
  assert.deepEqual(typesOf(example).at(-1), 'BreadcrumbList')
})

test('a reference entry with nothing of its own is kept, followed, out of every index', async () => {
  const thin = await read('en/api/HALF_PI/index.html')
  assert.match(thin, /name="robots" content="noindex, follow"/)
  assert.doesNotMatch(thin, /hreflang=/)
  assert.match(thin, /<link rel="canonical" href="[^"]+\/en\/api\/HALF_PI\/"/)
  for (const { code } of LANGUAGES) {
    assert.doesNotMatch(await read(`sitemap-${code}.xml`), /\/api\/HALF_PI\//, code)
    assert.doesNotMatch(await read(`${code}/api/wrap.clamp/index.html`), /hreflang=/, code)
  }
  // An entry with its own table or paragraph stays indexed.
  assert.match(
    await read('en/api/DEFAULT_PHYSICS_BUDGET/index.html'),
    /name="robots" content="index, follow/,
  )
  const entry = (fields: Partial<PortalEntry>): PortalEntry => ({
    id: 'X',
    section: 'types',
    kind: 'Constant',
    description: '',
    summary: 'One line.',
    ...fields,
  })
  assert.equal(isThin(entry({})), true)
  assert.equal(isThin(entry({ kind: 'Type', signature: 'type X = 1' })), true)
  assert.equal(isThin(entry({ returns: { type: 'X[]', desc: '' } })), true)
  assert.equal(isThin(entry({ description: 'A paragraph of its own.', summary: 'One.' })), false)
  assert.equal(isThin(entry({ members: [{ name: 'a', type: 'number', desc: 'A.' }] })), false)
  assert.equal(isThin(entry({ parameters: [{ name: 'a', type: 'number', desc: 'A.' }] })), false)
  assert.equal(isThin(entry({ example: 'x()' })), false)
})

test('the page for an unknown address names no address and no trail', async () => {
  const html = await read('404.html')
  assert.match(html, /name="robots" content="noindex, follow"/)
  assert.doesNotMatch(html, /og:url|rel="canonical"|hreflang=|BreadcrumbList|404\.html/)
})

test('the sitemaps list every indexed page, each dated, and the crawler rules name them', async () => {
  // A few reference entries differ by case alone (`Camera`, `camera`): two pages on the published
  // server, one folder on a disk that folds case (a Mac's), holding the page written last. Each
  // file is read for the address it says is its own.
  const fold = (href: string) => href.toLowerCase()
  const redirects = new Set(['/en/', ...LANGUAGES.map(({ code }) => `/${code}/learn/`)])
  const written = new Map<string, { own: string; indexed: boolean }>()
  for (const href of await addresses())
    if (!redirects.has(href)) {
      const html = await read(href === '/' ? 'index.html' : `${href.slice(1)}index.html`)
      const own = attribute(html, /<link rel="canonical" href="([^"]+)"/)!.replace(SITE_URL, '')
      written.set(fold(href), { own, indexed: !html.includes('content="noindex') })
    }
  const index = await read('sitemap.xml')
  const listed = new Set<string>()
  for (const { code } of LANGUAGES) {
    assert.match(
      index,
      new RegExp(
        `<sitemap><loc>${SITE_URL}/sitemap-${code}.xml</loc><lastmod>\\d{4}-\\d{2}-\\d{2}</lastmod></sitemap>`,
      ),
      code,
    )
    const sitemap = await read(`sitemap-${code}.xml`)
    assert.doesNotMatch(sitemap, /image:title/)
    const urls = [...sitemap.matchAll(/<url>[\s\S]*?<\/url>/g)].map(([url]) => url)
    for (const url of urls) {
      assert.match(url, /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/)
      listed.add(/<loc>([^<]+)<\/loc>/.exec(url)![1].replace(SITE_URL, ''))
    }
  }
  // Every indexed page listed, and every page listed written and indexed.
  assert.deepEqual(
    [...written.values()].filter(({ own, indexed }) => indexed && !listed.has(own)),
    [],
  )
  assert.deepEqual(
    [...listed].filter((href) => {
      const file = written.get(fold(href))
      return !file || (file.own === href && !file.indexed)
    }),
    [],
  )
  assert.match(await read('robots.txt'), new RegExp(`^Sitemap: ${SITE_URL}/sitemap.xml$`, 'm'))
  // The English home under its language sends to the root.
  assert.match(await read('en/index.html'), /url=\//)
  // The guide's folder sends to its language's home, which is the guide's.
  assert.match(await read('fr/learn/index.html'), /url=\/fr\//)
  // A local build reads the register of dates and never writes it.
  assert.equal(existsSync(LASTMOD_FILE) ? statSync(LASTMOD_FILE).mtimeMs : undefined, register)
})

test('each language has its summary for AI assistants, the root naming every one', async () => {
  const root = await read('llms.txt')
  for (const { code } of LANGUAGES) {
    assert.ok(root.includes(`(${SITE_URL}/${code}/llms.txt)`), code)
    assert.match(await read(`${code}/llms.txt`), /^# Trillion3D\n/)
  }
  assert.ok((await read('fr/llms.txt')).includes(`(${SITE_URL}/fr/learn/create-a-world/)`))
})

test('a page keeps its dates while its content does, and takes the day it changes', () => {
  const first = datedOf(undefined, 'a', '2026-12-01')
  assert.deepEqual(first, { hash: 'a', date: '2026-12-01', published: '2026-12-01' })
  assert.equal(datedOf(first, 'a', '2026-12-09'), first)
  assert.deepEqual(datedOf(first, 'b', '2026-12-09'), {
    hash: 'b',
    date: '2026-12-09',
    published: '2026-12-01',
  })
  // A build that draws no page keeps the register's dates, the build's day for a page it lacks.
  assert.equal(datedOf(first, undefined, '2026-12-09'), first)
  assert.equal(datedOf(undefined, undefined, '2026-12-09').date, '2026-12-09')
  assert.equal(contentHash(['a', 'b']), contentHash(['a', 'b']))
  assert.notEqual(contentHash(['a', 'b']), contentHash(['ab', '']))
  assert.match(contentHash(['a']), /^[0-9a-f]{16}$/)
  // The same register, whatever its order, is written the same, one field a line.
  const register = { '/b/': first, '/a/': first }
  assert.equal(registerText(register), registerText({ '/a/': first, '/b/': first }))
  assert.ok(registerText(register).startsWith('{\n  "/a/": {\n    "hash": "a",'))
  const sitemap = sitemapOf([{ href: '/a/', lastmod: '2026-12-01', alternates: [] }])
  assert.match(sitemap, /<loc>https:\/\/www\.trillion3d\.com\/a\/<\/loc>\n {4}<lastmod>2026-12-01</)
})

test('the words of a search result are judged by their characters, in each language', () => {
  const ok = 'A'.repeat(130)
  const page = (href: string, title: string, description: string, locale = 'en') => ({
    href,
    locale,
    title,
    description,
  })
  assert.deepEqual(metaFaults([page('/a/', 'Title', ok)]), [])
  // Characters, not bytes nor HTML: an accent counts once.
  assert.deepEqual(metaFaults([page('/a/', 'é'.repeat(60), 'é'.repeat(158))]), [])
  assert.deepEqual(metaFaults([page('/ja/a/', 'タイトル', 'あ'.repeat(60), 'ja')]), [])
  const faults = metaFaults([
    page('/a/', 'T'.repeat(61), 'short'),
    page('/b/', 'B', `${'B'.repeat(130)}…`),
    page('/c/', 'B', ok),
    page('/d/', 'D', ok),
    page('/ko/a/', '제목', '가'.repeat(120), 'ko'),
    page('/fr/a/', 'B', ok, 'fr'),
    page('/e/', 'E', `${'E'.repeat(110)} (\`../../gpu/sort/sortWgsl.ts\`).`),
    page('/f/', 'F', `${'F'.repeat(110)} WorldListener._life.`),
  ])
  assert.deepEqual(faults, [
    '/a/: title of 61 characters, over 60',
    '/a/: description of 5 characters, outside 120–158',
    '/b/: description ends on "…"',
    '/c/: same title as /b/',
    '/d/: same description as /c/',
    '/ko/a/: description of 120 characters, outside 50–80',
    '/e/: description names a source file',
    '/f/: description names a private member',
  ])
})

test('the portal preloads every module it imports before it runs, none it imports on demand', () => {
  const output = (imports: [string, 'import-statement' | 'dynamic-import'][]) => ({
    bytes: 1,
    inputs: {},
    exports: [],
    imports: imports.map(([path, kind]) => ({ path, kind })),
  })
  const outputs = {
    'dist/runtime/portal.js': output([
      ['dist/runtime/chunk-A.js', 'import-statement'],
      ['dist/runtime/chunk-L.js', 'dynamic-import'],
    ]),
    'dist/runtime/chunk-A.js': output([
      ['dist/runtime/chunk-B.js', 'import-statement'],
      ['dist/runtime/portal.js', 'import-statement'],
    ]),
    'dist/runtime/chunk-B.js': output([]),
    'dist/runtime/chunk-L.js': output([['dist/runtime/chunk-C.js', 'import-statement']]),
    'dist/runtime/chunk-C.js': output([]),
  } as unknown as Metafile['outputs']
  assert.deepEqual(portalPreload(outputs, 'dist/runtime/portal.js'), [
    'portal.js',
    'chunk-A.js',
    'chunk-B.js',
  ])
})

test("an example's page preloads the runtime modules its frame imports statically, none on demand", async () => {
  const built = await mkdtemp(join(tmpdir(), 'trillion3d-frame-'))
  try {
    await mkdir(join(built, 'runtime'))
    // The engine's files are the engine's list (`preloadManifest`), never read from its code:
    // `engine.js` here imports a file its list leaves out, which the page must not preload.
    const modules = {
      'engine.js': 'import{a}from"./core-A.js";import"./unlisted.js";export{a};',
      'engine.js.preload.json': '["engine.js","core-A.js"]',
      'core-A.js': 'const f=()=>import("./family-B.js");export const a=1;',
      'unlisted.js': 'export const u=0;',
      'family-B.js': 'export const b=2;',
      'kit.js': 'import"./chunk-C.js";import{a}from"./engine.js";export const k=a;',
      'chunk-C.js': 'export const c=3;',
      'chase.js': 'import"./engine.js";',
    }
    for (const [name, code] of Object.entries(modules))
      await writeFile(join(built, 'runtime', name), code)
    const source = `<script type="module">
      import { createWorld } from '../runtime/engine.js';
      import { controls } from '../runtime/kit.js';
      import { gone } from '../runtime/missing.js';
    </script>`
    assert.deepEqual(await frameModules(built, source), [
      'engine.js',
      'core-A.js',
      'kit.js',
      'chunk-C.js',
    ])
  } finally {
    await rm(built, { recursive: true, force: true })
  }
})

test('a page in a folder of its own under `examples/` preloads the runtime modules it imports', async () => {
  const built = await mkdtemp(join(tmpdir(), 'trillion3d-frame-'))
  try {
    await mkdir(join(built, 'runtime'))
    await writeFile(join(built, 'runtime', 'kit.js'), 'import"./chunk-C.js";export const k=1;')
    await writeFile(join(built, 'runtime', 'chunk-C.js'), 'export const c=3;')
    // The test charts' page, `examples/charts/chart.html`, imports from two folders up.
    const source = `<script type="module">import { controls } from '../../runtime/kit.js';</script>`
    assert.deepEqual(await frameModules(built, source), ['kit.js', 'chunk-C.js'])
  } finally {
    await rm(built, { recursive: true, force: true })
  }
})

test('a runtime module rewritten is read again in its place: one entry for each path', async () => {
  const built = await mkdtemp(join(tmpdir(), 'trillion3d-frame-'))
  try {
    await mkdir(join(built, 'runtime'))
    const kit = join(built, 'runtime', 'kit.js')
    const source = `import { controls } from '../runtime/kit.js';`
    await writeFile(join(built, 'runtime', 'chunk-C.js'), 'export const c=3;')
    await writeFile(kit, 'export const k=1;')
    await utimes(kit, 1, 1)
    assert.deepEqual(await frameModules(built, source), ['kit.js'])
    // The development server writes the pages again at each rebuild of the runtime.
    await writeFile(kit, 'import"./chunk-C.js";export const k=1;')
    await utimes(kit, 2, 2)
    assert.deepEqual(await frameModules(built, source), ['kit.js', 'chunk-C.js'])
    const held = [...runtimeModules.keys()].filter((key) => key.startsWith(built))
    assert.equal(held.length, 2, 'kit.js and chunk-C.js, once each')
  } finally {
    await rm(built, { recursive: true, force: true })
  }
})

test('a runtime module whose read failed is read again, not held failed', async () => {
  const built = await mkdtemp(join(tmpdir(), 'trillion3d-frame-'))
  try {
    await mkdir(join(built, 'runtime'))
    const kit = join(built, 'runtime', 'kit.js'),
      list = join(built, 'runtime', 'kit.js.preload.json')
    const source = `import { controls } from '../runtime/kit.js';`
    await writeFile(kit, 'export const k=1;')
    await utimes(kit, 1, 1)
    // The runtime's build caught writing the list: half of it on the disk.
    await writeFile(list, '["kit.js",')
    await utimes(list, 1, 1)
    await assert.rejects(frameModules(built, source))
    // The same times: only a read not held failed sees the list whole.
    await writeFile(list, '["kit.js","chunk-C.js"]')
    await utimes(list, 1, 1)
    assert.deepEqual(await frameModules(built, source), ['kit.js', 'chunk-C.js'])
  } finally {
    await rm(built, { recursive: true, force: true })
  }
})

test("a runtime module's preload list rewritten is read again, its module untouched", async () => {
  const built = await mkdtemp(join(tmpdir(), 'trillion3d-frame-'))
  try {
    await mkdir(join(built, 'runtime'))
    const kit = join(built, 'runtime', 'kit.js'),
      list = join(built, 'runtime', 'kit.js.preload.json')
    const source = `import { controls } from '../runtime/kit.js';`
    await writeFile(kit, 'export const k=1;')
    await utimes(kit, 1, 1)
    await writeFile(list, '["kit.js"]')
    await utimes(list, 1, 1)
    assert.deepEqual(await frameModules(built, source), ['kit.js'])
    await writeFile(list, '["kit.js","chunk-C.js"]')
    await utimes(list, 2, 2)
    assert.deepEqual(await frameModules(built, source), ['kit.js', 'chunk-C.js'])
  } finally {
    await rm(built, { recursive: true, force: true })
  }
})

test('a page drawn by the build holds its words and its title for the head alone', async () => {
  const render = (await loadReactComponents('site/app/prerender.tsx')) as {
    renderPage(route: { locale: string; area: string; id: string }): Promise<string>
  }
  const html = await render.renderPage({ locale: 'fr', area: 'learn', id: 'create-a-world' })
  assert.match(html, /^<title>/)
  assert.match(html, /<h1[^>]*>1\. [^<]+<\/h1>/)
  assert.ok(html.includes('href="/fr/learn/add-a-shape/"'))
  // Nothing held behind a fallback for a script to reveal: a robot that runs none reads it all.
  assert.doesNotMatch(html, /<!--\$\?-->|<div hidden id="S:/)
})
