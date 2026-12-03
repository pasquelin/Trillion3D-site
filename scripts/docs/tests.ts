/**
 * The site's unit tests: every `*.test.ts` the repository maintains, under `node --test`, two at a
 * time locally (`TRILLION3D_TEST_CONCURRENCY` overriding) and at full parallelism in the CI. They
 * read the site's sources and the pinned engine (`.engine/`, `scripts/engine.ts`); the API files
 * they read are written first when a source is newer, and the scene caches the example pages they
 * run read are compiled first when stale, by the native compiler (`pnpm run build:native`).
 */
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { generateApiFiles } from '../generate-api-reference.ts'
import { heavyStep } from '#engine/scripts/native/heavy-lock.ts'
import { ROOT } from '../engine.ts'
import { compileSiteCaches, type CookedScene, sceneOfManifest } from '../site-caches.ts'
import { repositoryFiles } from '#engine/scripts/git/repository-files.ts'

/** Whether `file`, a path from the root, is a unit test of the site. */
export const isUnitTest = (file: string) => /^(?:scripts|site|tests)\/.*\.test\.m?ts$/.test(file)

/** The cooked scenes whose caches the example pages run by `tests` (`runExample`) load by name: a
 *  page reads its cache from disk, which git never tracks. */
function pageTestScenes(tests: readonly string[]): CookedScene[] {
  const read = (path: string) => readFileSync(resolve(ROOT, path), 'utf8')
  const pages = new Set(
    tests.flatMap((file) =>
      [...read(file).matchAll(/runExample\(\s*'([\w-]+)'/g)].map(([, name]) => name),
    ),
  )
  const scenes = new Set<CookedScene>()
  for (const page of pages)
    for (const [, manifest] of read(`site/examples/${page}.html`).matchAll(
      /\.\.\/(assets\/[\w./-]+\/manifest\.json)/g,
    )) {
      const scene = sceneOfManifest(manifest)
      if (scene) scenes.add(scene)
    }
  return [...scenes]
}

const tests = (repositoryFiles(ROOT) ?? []).filter(isUnitTest).sort()
if (!tests.length) throw new Error('No unit test found.')
console.log(`Unit tests: ${tests.length}`)
await generateApiFiles()
compileSiteCaches(true, pageTestScenes(tests))
const concurrency = process.env.CI
  ? []
  : [`--test-concurrency=${process.env.TRILLION3D_TEST_CONCURRENCY || '2'}`]
await heavyStep('test', () => {
  const { status, error } = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--test', ...concurrency, ...tests],
    { stdio: 'inherit' },
  )
  if (error) throw error
  if (status !== 0) process.exit(status ?? 1)
})
