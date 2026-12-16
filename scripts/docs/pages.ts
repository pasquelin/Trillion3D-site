/**
 * Every page of the portal written whole, at its own address, in every language: what a reader
 * gets before the portal's script runs, what a search engine reads and what a link shared on a
 * social network shows. Each page carries its title and description, its canonical address and
 * its other languages, its card for sharing, and structured data saying what it is; the portal
 * then takes it over (`site/app/main.tsx`). Beside them: the sitemaps that list every page with its
 * languages and pictures, the crawler rules and the summary for AI assistants.
 */
import { once } from 'node:events'
import { mkdir, writeFile } from 'node:fs/promises'
import { availableParallelism } from 'node:os'
import { dirname, resolve } from 'node:path'
import { isMainThread, Worker, workerData } from 'node:worker_threads'
import { loadReactComponents } from './render-react.ts'
import { clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import { withMeasurement } from './measurement.ts'
import { LANGUAGES } from '../../site/content/i18n/dictionary.ts'
import type { PortalEntry } from '../../site/content/model.ts'
import type { PortalRoute, ResolvedPage } from '../../site/app/portal/routes.ts'

/** The one public address of the site, every absolute link's start. */
export const SITE_URL = 'https://www.trillion3d.com'
/** The engine's public repository: the organisation's other face, for structured data. */
const REPOSITORY = 'https://github.com/pasquelin/Trillion3D'
/** Google Search Console's proof that the site is ours: it reads it on the home page, written on every page. */
const GOOGLE_SITE_VERIFICATION = '8APyLu4uZCdr8eCbgAxMeR-VIzHgOegXcSaiC4cXOoE'

/** The picture shared for a page without one of its own: a world the engine drew, its size. */
const SITE_IMAGE = {
  path: '/assets/gallery/signature-architecture/preview.png',
  width: 1600,
  height: 1040,
}

/** The words a crawler reads in a page: every page indexed and followed, its pictures large. */
const INDEXED = 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'

/** The renderer the build compiles from the portal's own sources (`site/app/prerender.tsx`). */
type Prerender = typeof import('../../site/app/prerender.tsx')
type Language = Prerender['LANGUAGES'][number]

/** One page to write: its route, what it resolves to, and the address it is served at. */
interface Page {
  route: PortalRoute
  page: ResolvedPage
  href: string
}

const escapeHtml = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** JSON inside a `<script>`: nothing in it can close the element. */
const scriptJson = (value: unknown) => JSON.stringify(value).replace(/</g, '\\u003c')

/** The file a page's address is served from, under `out`: a folder's `index.html`. */
const fileOf = (out: string, href: string) => resolve(out, `.${href}`, 'index.html')

/** `og:locale`'s form of a language: its code and its flag's region, `fr_FR`. */
const ogLocale = ({ code, flag }: Language) => `${code.split('-')[0]}_${flag.toUpperCase()}`

/** Every page of `locale`: the home, the lessons, the reference and its index, the examples and
 *  their gallery, the sandbox. */
function pagesOf(render: Prerender, locale: string, entries: PortalEntry[]): Page[] {
  const exampleIds = render.writtenExampleIds
  const routes: PortalRoute[] = [
    { locale, area: 'learn', id: 'home' },
    ...entries.map((entry): PortalRoute => ({
      locale,
      area: render.entryArea(entry),
      id: entry.id,
    })),
    { locale, area: 'api', id: '' },
    { locale, area: 'examples', id: '' },
    ...exampleIds.map((id): PortalRoute => ({ locale, area: 'examples', id })),
    { locale, area: 'sandbox', id: '' },
  ]
  return routes.map((route) => ({
    route,
    page: render.resolvePage(route, entries, exampleIds),
    href: render.routeHref(route),
  }))
}

/** The picture shared for `page`, absolute: an example's render, else the site's. */
function imageOf(render: Prerender, page: ResolvedPage) {
  const own = page.kind === 'example' ? render.shareThumbnailOf(page.id) : undefined
  if (own && own !== render.examplePlaceholder)
    return { url: SITE_URL + own.replace(/^\.?\/?/, '/'), ...render.RENDER_SIZE }
  return { url: SITE_URL + SITE_IMAGE.path, width: SITE_IMAGE.width, height: SITE_IMAGE.height }
}

/** The organisation every page is published by. */
const PUBLISHER = {
  '@type': 'Organization',
  '@id': `${SITE_URL}/#organization`,
  name: 'Trillion3D',
  url: `${SITE_URL}/`,
  logo: `${SITE_URL}/favicon.ico`,
  sameAs: [REPOSITORY],
}

/** What `page` is, for a search engine: the site and the engine on the home, an article for a
 *  lesson or a reference entry, a collection for a gallery or an index; a trail of where it sits
 *  on every page but the home. */
function structuredData(
  render: Prerender,
  item: Page,
  meta: { title: string; description: string; url: string; image: string; language: Language },
  pages: Page[],
) {
  const { route, page } = item
  const home = `${SITE_URL}${render.routeHref({ locale: route.locale, area: 'learn', id: 'home' })}`
  const common = {
    url: meta.url,
    name: meta.title,
    description: meta.description,
    inLanguage: meta.language.hreflang,
    isPartOf: { '@id': `${SITE_URL}/#website` },
    publisher: { '@id': PUBLISHER['@id'] },
  }
  const graph: object[] = []
  if (page.kind === 'home')
    graph.push(
      PUBLISHER,
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: 'Trillion3D',
        description: meta.description,
        inLanguage: meta.language.hreflang,
        publisher: { '@id': PUBLISHER['@id'] },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${SITE_URL}/#engine`,
        name: 'Trillion3D',
        applicationCategory: 'DeveloperApplication',
        applicationSubCategory: '3D engine',
        operatingSystem: 'Web browser',
        softwareRequirements: 'A browser with WebGPU',
        description: meta.description,
        url: `${SITE_URL}/`,
        image: meta.image,
        screenshot: meta.image,
        codeRepository: REPOSITORY,
        publisher: { '@id': PUBLISHER['@id'] },
      },
      { '@type': 'WebPage', ...common, about: { '@id': `${SITE_URL}/#engine` } },
    )
  else if (page.kind === 'entry')
    graph.push({
      '@type': 'TechArticle',
      ...common,
      headline: render.pageName(page, route.locale).slice(0, 110),
      image: meta.image,
      author: { '@id': PUBLISHER['@id'] },
      about: { '@id': `${SITE_URL}/#engine` },
      mainEntityOfPage: meta.url,
    })
  else if (page.kind === 'examples' || page.kind === 'api-index') {
    const area = page.kind === 'examples' ? 'examples' : 'api'
    const listed = pages.filter((other) => other.route.area === area && other.route.id)
    graph.push({
      '@type': 'CollectionPage',
      ...common,
      image: meta.image,
      mainEntity: {
        '@type': 'ItemList',
        numberOfItems: listed.length,
        itemListElement: listed.map((other, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          url: `${SITE_URL}${other.href}`,
          name: render.pageName(other.page, route.locale),
        })),
      },
    })
  } else
    graph.push({
      '@type': 'WebPage',
      ...common,
      primaryImageOfPage: { '@type': 'ImageObject', url: meta.image },
      about: { '@id': `${SITE_URL}/#engine` },
    })
  if (page.kind !== 'home') {
    const trail = [{ name: 'Trillion3D', url: home }]
    const areaRoute = { ...route, id: route.area === 'learn' ? 'home' : '' }
    if (route.area !== 'learn' && route.id)
      trail.push({
        name: render.pageName(render.resolvePage(areaRoute, []), route.locale),
        url: `${SITE_URL}${render.routeHref(areaRoute)}`,
      })
    trail.push({ name: render.pageName(page, route.locale), url: meta.url })
    graph.push({
      '@type': 'BreadcrumbList',
      itemListElement: trail.map((step, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: step.name,
        item: step.url,
      })),
    })
  }
  return { '@context': 'https://schema.org', '@graph': graph }
}

/** The same page in each language that has it, and the English one for any other reader
 *  (`x-default`): the head's links and the sitemap's, which a search engine wants identical. */
function alternatesOf(render: Prerender, route: PortalRoute, hrefs: Map<string, Set<string>>) {
  const alternates = render.LANGUAGES.flatMap((language) => {
    const href = render.routeHref({ ...route, locale: language.code })
    return hrefs.get(language.code)?.has(href)
      ? [{ language, hreflang: language.hreflang, href }]
      : []
  })
  const english = alternates.find(({ language }) => language.code === 'en')
  return english ? [...alternates, { ...english, hreflang: 'x-default' }] : alternates
}

/** The page's `<head>`: its words for a search result, its other languages, its card for a
 *  social network, its structured data, then the portal's styles and script. */
function head(
  render: Prerender,
  item: Page,
  title: string,
  prompt: string | undefined,
  hrefs: Map<string, Set<string>>,
  pages: Page[],
) {
  const { route, page, href } = item
  const language = render.LANGUAGES.find(({ code }) => code === route.locale)!
  const seo = render.dictionaryOf(route.locale).seo
  const url = `${SITE_URL}${href}`
  const description = render.pageDescription(page, route.locale, prompt)
  const image = imageOf(render, page)
  const name = render.pageName(page, route.locale)
  const imageAlt =
    page.kind === 'example' ? seo.imageAlt.replace('{{title}}', name) : seo.siteImageAlt
  const robots = page.kind === 'not-found' ? 'noindex, follow' : INDEXED
  const alternates = alternatesOf(render, route, hrefs)
  const lines = [
    '<meta charset="utf-8" />',
    // Every page is a folder deep under its language; the portal's own paths (flags, pictures,
    // examples' frames) are written from the root.
    '<base href="/" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    '<meta name="theme-color" content="#07111f" />',
    render.THEME_SCRIPT,
    `<title>${escapeHtml(title)}</title>`,
    `<meta name="description" content="${escapeHtml(description)}" />`,
    `<meta name="robots" content="${robots}" />`,
    // The page for an unknown address names no address of its own.
    ...(page.kind === 'not-found' ? [] : [`<link rel="canonical" href="${url}" />`]),
    ...alternates.map(
      (alternate) =>
        `<link rel="alternate" hreflang="${alternate.hreflang}" href="${SITE_URL}${alternate.href}" />`,
    ),
    `<link rel="sitemap" type="application/xml" href="/sitemap.xml" />`,
    `<meta property="og:site_name" content="Trillion3D" />`,
    `<meta property="og:type" content="${page.kind === 'entry' ? 'article' : 'website'}" />`,
    `<meta property="og:title" content="${escapeHtml(title)}" />`,
    `<meta property="og:description" content="${escapeHtml(description)}" />`,
    `<meta property="og:url" content="${url}" />`,
    `<meta property="og:locale" content="${ogLocale(language)}" />`,
    ...alternates
      .filter((alternate) => alternate.hreflang !== 'x-default')
      .filter((alternate) => alternate.language.code !== route.locale)
      .map(
        ({ language: other }) =>
          `<meta property="og:locale:alternate" content="${ogLocale(other)}" />`,
      ),
    `<meta property="og:image" content="${image.url}" />`,
    `<meta property="og:image:secure_url" content="${image.url}" />`,
    `<meta property="og:image:type" content="image/png" />`,
    `<meta property="og:image:width" content="${image.width}" />`,
    `<meta property="og:image:height" content="${image.height}" />`,
    `<meta property="og:image:alt" content="${escapeHtml(imageAlt)}" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${escapeHtml(title)}" />`,
    `<meta name="twitter:description" content="${escapeHtml(description)}" />`,
    `<meta name="twitter:image" content="${image.url}" />`,
    `<meta name="twitter:image:alt" content="${escapeHtml(imageAlt)}" />`,
    `<meta name="application-name" content="Trillion3D" />`,
    `<meta name="google-site-verification" content="${GOOGLE_SITE_VERIFICATION}" />`,
    `<meta name="apple-mobile-web-app-title" content="Trillion3D" />`,
    '<link rel="icon" href="/favicon.ico" />',
    '<link rel="stylesheet" href="/css/site.css" />',
    '<link rel="modulepreload" href="/runtime/portal.js" />',
    `<script type="application/ld+json">${scriptJson(
      structuredData(render, item, { title, description, url, image: image.url, language }, pages),
    )}</script>`,
    '<script type="module" src="/runtime/portal.js"></script>',
  ]
  return { lines, image, language, alternates }
}

/** The page's whole document: its head, then the portal as the build drew it, marked with the
 *  address it was drawn for (`href`, empty when it holds no drawing) so the portal takes it over
 *  only there (`main.tsx`). */
function document(lines: string[], language: Language, href: string, body: string) {
  return [
    '<!doctype html>',
    `<html lang="${language.hreflang}" dir="${language.rtl ? 'rtl' : 'ltr'}" data-theme="light">`,
    '  <head>',
    ...lines.map((line) => `    ${line}`),
    '  </head>',
    '  <body>',
    href
      ? `    <div id="portal" data-route="${escapeHtml(href)}">${body}</div>`
      : '    <div id="portal"></div>',
    '  </body>',
    '</html>',
    '',
  ].join('\n')
}

/** The portal as the build drew it, and what React writes before it for the head: the page's
 *  `<title>`, which the head has already, and the resources to fetch early (the page's largest
 *  picture), which go to the head. */
function splitHead(html: string) {
  const hoisted = /^(?:<title>[\s\S]*?<\/title>|<(?:link|meta)\b[^>]*>)*/.exec(html)![0]
  if (!hoisted.includes('<title>')) throw new Error(`A page has no title: ${html.slice(0, 120)}`)
  return {
    early: hoisted.match(/<(?:link|meta)\b[^>]*>/g) ?? [],
    body: html.slice(hoisted.length),
  }
}

/** The sitemap of one language: each of its pages with its other languages and its picture. */
function sitemapOf(
  pages: {
    href: string
    alternates: { hreflang: string; href: string }[]
    image?: { url: string; title: string }
  }[],
) {
  const urls = pages.map(({ href, alternates, image }) =>
    [
      '  <url>',
      `    <loc>${escapeHtml(SITE_URL + href)}</loc>`,
      ...alternates.map(
        (alternate) =>
          `    <xhtml:link rel="alternate" hreflang="${alternate.hreflang}" href="${escapeHtml(SITE_URL + alternate.href)}" />`,
      ),
      ...(image
        ? [
            '    <image:image>',
            `      <image:loc>${escapeHtml(image.url)}</image:loc>`,
            `      <image:title>${escapeHtml(image.title)}</image:title>`,
            '    </image:image>',
          ]
        : []),
      '  </url>',
    ].join('\n'),
  )
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n')
}

/** The crawler rules: every page open to every crawler, search engines' and AI assistants'
 *  alike, but the scenes' compiled caches — gigabytes of binary a crawler can do nothing with —;
 *  the sitemaps named. */
const ROBOTS = [
  'User-agent: *',
  'Allow: /',
  'Disallow: /assets/examples/*/cache/',
  'Disallow: /assets/examples/*/cache-rank/',
  'Disallow: /assets/gallery/*/cache/',
  '',
  `Sitemap: ${SITE_URL}/sitemap.xml`,
  '',
].join('\n')

/** The site in a few lines for an AI assistant (llms.txt): what Trillion3D is, then where its
 *  lessons, its reference and its examples are, in English. */
function llmsText(render: Prerender, english: Page[]) {
  const seo = render.dictionaryOf('en').seo
  const link = ({ page, href }: Page) =>
    `- [${render.pageName(page, 'en')}](${SITE_URL}${href}): ${render.pageDescription(page, 'en')}`
  const lessons = english.filter(
    ({ page, route }) => page.kind === 'entry' && route.area === 'learn',
  )
  const areas = english.filter(({ page }) =>
    ['examples', 'api-index', 'sandbox'].includes(page.kind),
  )
  return [
    '# Trillion3D',
    '',
    `> ${seo.homeDescription}`,
    '',
    `Source: ${REPOSITORY}. Every page exists in ${render.LANGUAGES.length} languages; the sitemap lists them: ${SITE_URL}/sitemap.xml.`,
    '',
    '## Lessons',
    '',
    ...lessons.map(link),
    '',
    '## Reference, examples, sandbox',
    '',
    ...areas.map(link),
    '',
  ].join('\n')
}

/** What `writePages` writes at the root of the built site: the English home, the page for an
 *  unknown address, the crawler files, a folder per language. */
export const PAGE_ENTRIES = [
  'index.html',
  '404.html',
  'robots.txt',
  'llms.txt',
  'sitemap.xml',
  ...LANGUAGES.map(({ code }) => `sitemap-${code}.xml`),
  ...LANGUAGES.map(({ code }) => code),
]

/** A page that only sends its reader to `href`, the canonical address of what it names. */
export const redirect = (href: string) =>
  `<!doctype html>\n<meta charset="utf-8" />\n<title>Trillion3D</title>\n` +
  `<link rel="canonical" href="${SITE_URL}${href}" />\n` +
  `<meta http-equiv="refresh" content="0; url=${href}" />\n` +
  `<a href="${href}">${SITE_URL}${href}</a>\n`

/** The pages of each language of `codes`, with the entries they are drawn from. */
async function collect(render: Prerender, codes: string[]) {
  const byLanguage = new Map<string, { entries: PortalEntry[]; pages: Page[] }>()
  for (const code of codes) {
    const entries = await render.loadEntries(code)
    byLanguage.set(code, { entries, pages: pagesOf(render, code, entries) })
  }
  return byLanguage
}

/** The portal's renderer, compiled from its sources. */
const loadRender = async () =>
  (await loadReactComponents('site/app/prerender.tsx')) as unknown as Prerender

/** Writes the pages of the language `code` and its sitemap; `hrefs`, every language's addresses,
 *  what a page's other languages are read from. `published`, each page holds the portal as it
 *  draws it, with the audience measurement; otherwise its head alone, which every crawler reads,
 *  and the portal draws the page when it runs. */
async function writeLanguage(
  render: Prerender,
  code: string,
  { entries, pages }: { entries: PortalEntry[]; pages: Page[] },
  hrefs: Map<string, Set<string>>,
  out: string,
  published: boolean,
) {
  const prompts = await render.loadPrompts(code)
  const listed = []
  for (const item of pages) {
    const { route, page, href } = item
    const title = render.pageTitle(page, code)
    const { early, body } = published
      ? splitHead(await render.renderPage(route, route.area === 'api' ? entries : undefined))
      : { early: [], body: '' }
    const prompt = page.kind === 'example' ? prompts[page.id] : undefined
    const { lines, image, language, alternates } = head(render, item, title, prompt, hrefs, pages)
    const written = document([...lines, ...early], language, published ? href : '', body)
    const file = fileOf(out, href)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, published ? withMeasurement(written) : written)
    listed.push({
      href,
      alternates,
      image:
        page.kind === 'example' || page.kind === 'home'
          ? { url: image.url, title: render.pageName(page, code) }
          : undefined,
    })
  }
  await writeFile(resolve(out, `sitemap-${code}.xml`), sitemapOf(listed))
}

/** What a worker is given: the languages it writes, where, and every language's addresses. */
interface PagesWork {
  out: string
  codes: string[]
  hrefs: [string, string[]][]
}

/** The most workers that draw pages at once: the processor's cores but one, the build's own. */
const WORKERS = clampLowWins(availableParallelism() - 1, 1, 8)

/** Draws the pages of every language with `WORKERS` workers, the languages dealt between them. */
async function drawInWorkers(out: string, codes: string[], hrefs: Map<string, Set<string>>) {
  const addresses = [...hrefs].map(([code, set]): [string, string[]] => [code, [...set]])
  const shares = Array.from({ length: Math.min(WORKERS, codes.length) }, (_, worker) =>
    codes.filter((_, index) => index % WORKERS === worker),
  )
  const workers = shares.map(
    (share) =>
      new Worker(new URL(import.meta.url), {
        workerData: { out, codes: share, hrefs: addresses } satisfies PagesWork,
      }),
  )
  try {
    await Promise.all(
      workers.map((worker) =>
        // `once` rejects on the worker's `error` event by itself.
        once(worker, 'exit').then(([code]) => {
          if (code !== 0) throw new Error(`A page worker stopped: ${code}`)
        }),
      ),
    )
  } catch (error) {
    // One page that fails stops the build at once, not after the other languages are written.
    await Promise.all(workers.map((worker) => worker.terminate()))
    throw error
  }
}

/**
 * Writes every page of the portal under `out`, at its address, in every language, with the
 * sitemaps, the crawler rules and `llms.txt`; `published`, each page with the audience
 * measurement and the portal drawn in it, by workers — the deployed site. A local build writes
 * each page's head alone, at once: the portal draws it when it runs.
 */
export async function writePages(out: string, published: boolean) {
  const render = await loadRender()
  const codes = render.LANGUAGES.map(({ code }) => code)
  const byLanguage = await collect(render, codes)
  const hrefs = new Map(
    [...byLanguage].map(([code, { pages }]) => [code, new Set(pages.map(({ href }) => href))]),
  )
  if (published) await drawInWorkers(out, codes, hrefs)
  else
    await Promise.all(
      codes.map((code) => writeLanguage(render, code, byLanguage.get(code)!, hrefs, out, false)),
    )
  await writeFile(
    resolve(out, 'sitemap.xml'),
    [
      '<?xml version="1.0" encoding="UTF-8"?>',
      '<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
      ...codes.map((code) => `  <sitemap><loc>${SITE_URL}/sitemap-${code}.xml</loc></sitemap>`),
      '</sitemapindex>',
      '',
    ].join('\n'),
  )
  await writeFile(resolve(out, 'robots.txt'), ROBOTS)
  await writeFile(resolve(out, 'llms.txt'), llmsText(render, byLanguage.get('en')!.pages))
  // The English home lives at the root: its address under the language sends there.
  await writeFile(fileOf(out, '/en/'), redirect('/'))
  // The guide has no index of its own: its home is the language's. Without these the server
  // answers a folder it may not list, `/fr/learn/`, with a 403.
  await Promise.all(
    codes.map((locale) =>
      writeFile(
        fileOf(out, `/${locale}/learn/`),
        redirect(render.routeHref({ locale, area: 'learn', id: 'home' })),
      ),
    ),
  )
  // The page for an address the site does not have, kept out of every index; the portal draws
  // it for the address asked.
  const missing: Page = {
    route: { locale: 'en', area: 'learn', id: '404' },
    page: { kind: 'not-found' },
    href: '/404.html',
  }
  const title = render.pageTitle(missing.page, 'en')
  const { lines, language } = head(render, missing, title, undefined, new Map(), [])
  const notFound = document(lines, language, '', '')
  await writeFile(resolve(out, '404.html'), published ? withMeasurement(notFound) : notFound)
}

// A worker of `drawInWorkers`: its languages' pages, drawn.
if (!isMainThread && (workerData as PagesWork | undefined)?.codes) {
  const { out, codes, hrefs } = workerData as PagesWork
  const render = await loadRender()
  const byLanguage = await collect(render, codes)
  const addresses = new Map(hrefs.map(([code, list]) => [code, new Set(list)]))
  for (const code of codes)
    await writeLanguage(render, code, byLanguage.get(code)!, addresses, out, true)
}
