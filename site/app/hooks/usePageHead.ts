import { useEffect, useRef } from 'react'

/** The head lines that describe one page: its words for a search result, its address, its other
 *  languages, its card for a social network and its structured data. The title is not among
 *  them: the portal writes it (`App.tsx`). */
const PAGE_LINES = [
  'meta[name="description"]',
  'meta[name="robots"]',
  'link[rel="canonical"]',
  'link[rel="alternate"][hreflang]',
  'meta[property^="og:"]',
  'meta[name^="twitter:"]',
  'script[type="application/ld+json"]',
].join(',')

/** The head of the document the build wrote at `href`, read only until it ends. */
async function writtenHead(href: string, signal: AbortSignal): Promise<string> {
  const response = await fetch(href, { signal })
  const reader = response.body?.getReader()
  if (!reader) return ''
  const decoder = new TextDecoder()
  let text = ''
  for (;;) {
    const { done, value } = await reader.read()
    if (value) text += decoder.decode(value, { stream: true })
    const end = text.indexOf('</head>')
    if (end >= 0) {
      void reader.cancel()
      return text.slice(0, end)
    }
    if (done) return text
  }
}

/** Puts the head of the page the build wrote at `href` in place of the one the document
 *  opened with. */
function adoptHead(document: Document, written: string) {
  const parsed = new DOMParser().parseFromString(`${written}</head><body></body>`, 'text/html')
  const lines = [...parsed.head.querySelectorAll(PAGE_LINES)]
  if (lines.length === 0) return
  for (const stale of document.head.querySelectorAll(PAGE_LINES)) stale.remove()
  for (const line of lines) document.head.append(document.importNode(line, true))
  const root = parsed.documentElement
  if (root.lang) document.documentElement.lang = root.lang
  if (root.dir) document.documentElement.dir = root.dir
}

/**
 * Keeps the head true to the page shown. The build writes each page whole, so a page opened by
 * its address is right as it comes; a click inside the portal changes the page without loading a
 * document, and left alone the head would still describe the first one (its canonical address,
 * its description, its languages). The new page's own head is read from the server, the same
 * lines a crawler reads there, never rebuilt here. So is the first page's when the document
 * came with another's.
 */
export function usePageHead(href: string) {
  // The page whose head the document came with: the address's own when the build wrote it, else
  // another's (a home moved to the reader's language, a former address), read at once.
  const opened = useRef(
    typeof document === 'undefined' ? href : document.getElementById('portal')?.dataset.route,
  )
  useEffect(() => {
    if (href === opened.current) return
    opened.current = ''
    const abort = new AbortController()
    writtenHead(href, abort.signal)
      .then((written) => adoptHead(document, written))
      .catch(() => {})
    return () => abort.abort()
  }, [href])
}
