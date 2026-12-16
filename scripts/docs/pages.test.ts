// The pages the build writes for readers, search engines and social networks (`pages.ts`): every
// address of every language, each head complete, the sitemaps naming exactly the pages written.
import assert from 'node:assert/strict'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import test from 'node:test'
import { SITE_URL, writePages } from './pages.ts'
import { loadReactComponents } from './render-react.ts'
import { LANGUAGES } from '../../site/content/i18n/dictionary.ts'

const out = await mkdtemp(join(tmpdir(), 'trillion3d-pages-'))
test.after(() => rm(out, { recursive: true, force: true }))
await writePages(out, false)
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
  const data = JSON.parse(attribute(html, /<script type="application\/ld\+json">(.*?)<\/script>/)!)
  const types = data['@graph'].map((node: { '@type': string }) => node['@type'])
  assert.deepEqual(types, ['Organization', 'WebSite', 'SoftwareApplication', 'WebPage'])
})

test('every page of a language names its own address and its other languages', async () => {
  const html = await read('fr/learn/create-a-world/index.html')
  assert.match(html, /<html lang="fr" dir="ltr"/)
  assert.equal(
    attribute(html, /<link rel="canonical" href="([^"]+)"/),
    `${SITE_URL}/fr/learn/create-a-world/`,
  )
  assert.ok(html.includes(`hreflang="ar" href="${SITE_URL}/ar/learn/create-a-world/"`))
  assert.match(await read('ar/examples/a-first-world/index.html'), /<html lang="ar" dir="rtl"/)
  // An example shares its own render, described in its language.
  const example = await read('de/examples/a-first-world/index.html')
  assert.ok(example.includes(`content="${SITE_URL}/assets/examples/thumbnails/a-first-world.png"`))
  assert.match(example, /"BreadcrumbList"/)
})

test('the sitemaps list every page written, no more, and the crawler rules name them', async () => {
  // Compared without case: a few reference entries differ by it alone (`Camera`, `camera`), two
  // pages on the published server, one folder on a disk that folds case (a Mac's).
  const fold = (href: string) => href.toLowerCase()
  const redirects = new Set(['/en/', ...LANGUAGES.map(({ code }) => `/${code}/learn/`)])
  const written = new Set((await addresses()).filter((href) => !redirects.has(href)).map(fold))
  const index = await read('sitemap.xml')
  const listed = new Set<string>()
  for (const { code } of LANGUAGES) {
    assert.ok(index.includes(`${SITE_URL}/sitemap-${code}.xml`), code)
    for (const [, url] of (await read(`sitemap-${code}.xml`)).matchAll(/<loc>([^<]+)<\/loc>/g))
      listed.add(fold(url.replace(SITE_URL, '')))
  }
  assert.deepEqual(
    [...written].filter((href) => !listed.has(href)),
    [],
  )
  assert.deepEqual(
    [...listed].filter((href) => !written.has(href)),
    [],
  )
  assert.match(await read('robots.txt'), new RegExp(`^Sitemap: ${SITE_URL}/sitemap.xml$`, 'm'))
  // The English home under its language sends to the root.
  assert.match(await read('en/index.html'), /url=\//)
  // The guide's folder sends to its language's home, which is the guide's.
  assert.match(await read('fr/learn/index.html'), /url=\/fr\//)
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
