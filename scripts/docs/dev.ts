/** The local site while its sources change (`pnpm docs:dev`): the server of `docs:serve`, the
 *  steps of `buildSite` a changed file is read by run again, then every open page reloads. */
import { readFileSync, watch } from 'node:fs'
import type { ServerResponse } from 'node:http'
import { resolve, sep } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createDocsServer, DOCS_PORT } from './serve.ts'
import { inHead } from './measurement.ts'
import { buildSiteAfresh, ENGINE_KIT, ENGINE_PACKAGES, SITE_OUTPUT, SITE_STEPS } from './site.ts'
import { ROOT } from '../engine.ts'
import { ignoredPaths } from '../git-paths.ts'
import { contentType, listen } from '#engine/scripts/check/static-server.ts'

/** The event stream an open page listens on. Only this server adds it, to the pages it serves:
 *  the built tree never holds it (checked by `scripts/docs/measurement.test.ts`). */
export const RELOAD_EVENTS = '/__docs-dev/reload'
/** A framed example reloads with the page that frames it, never alone. */
const RELOAD_SCRIPT = `<script>if (self === top) new EventSource('${RELOAD_EVENTS}').onmessage = () => location.reload();</script>`

/** The folders followed, under the root: the engine and its charts, the site and its examples. A
 *  chart added or taken away changes the list of pages, which is read once: a restart shows it. */
const FOLLOWED = [ENGINE_PACKAGES, ENGINE_KIT, 'site']
/** The build's own code, under the root: each build reads it afresh (`buildSiteAfresh`), but the
 *  running server keeps the code it started with — its own, and which steps a change runs. */
const BUILD_SCRIPTS = 'scripts'
/** The engine's checkout, under the root: its own ignore rules name what of it is a product. */
const ENGINE_FOLDER = '.engine/'

/** The `paths` (under `root`) git ignores: the site's by its rules, the engine's by the engine's. */
function ignoredUnder(root: string, paths: string[]): Set<string> {
  const engine = paths.filter((path) => path.startsWith(ENGINE_FOLDER))
  const site = paths.filter((path) => !path.startsWith(ENGINE_FOLDER))
  const inEngine = engine.map((path) => path.slice(ENGINE_FOLDER.length))
  return new Set([
    ...ignoredPaths(site, root),
    ...ignoredPaths(inEngine, resolve(root, ENGINE_FOLDER)).map((path) => ENGINE_FOLDER + path),
  ])
}

/** Whether the `/`-separated `path` is `entry` or lies under it. */
const underOrAt = (path: string, entry: string) => path === entry || path.startsWith(`${entry}/`)

/** The steps, in order, that read one of `paths` (relative to the root, `/`-separated) or what an
 *  earlier one of them writes. */
export const stepsReading = (paths: Iterable<string>) => {
  const changed = [...paths]
  return SITE_STEPS.filter(({ reads, files, writes = [] }) => {
    const read = changed.some(
      (path) => (!files || files.test(path)) && reads.some((entry) => underOrAt(path, entry)),
    )
    if (read) changed.push(...writes)
    return read
  })
}

/** Serves `out` as `docs:serve` does, its pages with the reload script, and rebuilds it from
 *  `root` after each change of a followed folder. `out` is built already. */
export async function followSite(root: string, out: string, port = 0) {
  const pages = new Set<ServerResponse>()
  const server = createDocsServer(out, {
    answer: (request, response, url) => {
      if (url.pathname !== RELOAD_EVENTS) return false
      response.writeHead(200, { 'content-type': 'text/event-stream' }).write(': open\n\n')
      pages.add(response)
      request.once('close', () => pages.delete(response))
      return true
    },
    transform: (file) =>
      file.endsWith('.html')
        ? { type: contentType('.html'), text: inHead(readFileSync(file, 'utf8'), RELOAD_SCRIPT) }
        : undefined,
  })

  let changed = new Set<string>()
  /** The paths of a failed rebuild: their steps run again with the next change. */
  let failed = new Set<string>()
  let building: Promise<void> | undefined
  /** Runs the steps the changed paths name until no change is left, then reloads the pages. */
  async function rebuild() {
    // A save is often several events: they are gathered before the first step runs.
    await new Promise((settle) => setTimeout(settle, 50))
    while (changed.size) {
      const fresh = [...changed]
      changed = new Set()
      // What git ignores is never read by the build or written by it: dependencies, products,
      // the API files and the scene caches, so a rebuild does not restart itself.
      const ignored = ignoredUnder(root, fresh)
      // A set: a failure after a failure keeps each path once, never a list that grows each time.
      const paths = new Set([...failed, ...fresh.filter((path) => !ignored.has(path))])
      const steps = stepsReading(paths)
      if (!steps.length) continue
      try {
        await buildSiteAfresh(root, out, false, steps)
      } catch (error) {
        // A step empties its folder first: the pages are not reloaded onto a half-built tree.
        failed = paths
        console.error('docs:dev: the rebuild failed, it runs again with the next change:', error)
        continue
      }
      failed = new Set()
      console.log(`docs:dev: rebuilt ${steps.map(({ name }) => name).join(', ')}`)
      for (const page of pages) page.write('data: reload\n\n')
    }
    building = undefined
  }
  // Listening first: a port in use fails before any folder is followed.
  const listening = await listen(server, port)
  const watchers = FOLLOWED.map((folder) =>
    watch(resolve(root, folder), { recursive: true }, (_, name) => {
      if (!name) return
      changed.add(`${folder}/${name.split(sep).join('/')}`)
      building ??= rebuild()
    }),
  )
  // Each build runs in a worker of its own, which reads the build's code as it is now; this
  // thread keeps what it loaded at start, the server and the list of steps, until a restart.
  let stale = false
  watchers.push(
    watch(resolve(root, BUILD_SCRIPTS), { recursive: true }, (_, name) => {
      if (stale || !name?.endsWith('.ts') || name.endsWith('.test.ts')) return
      stale = true
      console.warn(
        `docs:dev: the build's code changed (${BUILD_SCRIPTS}/${name.split(sep).join('/')}): the next rebuild builds with it, but docs:dev itself runs its old code until a restart`,
      )
    }),
  )
  /** Stops following and closes the server, the open pages' streams with it. */
  const close = async () => {
    for (const watcher of watchers) watcher.close()
    // A rebuild under way ends first, so nothing is written into `out` once it is closed.
    await building
    const closed = new Promise((done) => server.close(done))
    server.closeAllConnections()
    return closed
  }
  return { port: listening, close }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await buildSiteAfresh()
  const { port } = await followSite(ROOT, SITE_OUTPUT, DOCS_PORT)
  console.log(`Learning portal, following its sources: http://127.0.0.1:${port}`)
}
