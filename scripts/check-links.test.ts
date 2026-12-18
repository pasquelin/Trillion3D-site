import { decodeLinkComponent } from '../site/content/uri.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { checkLinks, checkSiteLinks } from './check-links.ts'

test('reports a broken link in an ordinary file but ignores the same broken link under tests/assets', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'trillion3d-check-links-'))
  try {
    await mkdir(join(directory, 'docs'), { recursive: true })
    await mkdir(join(directory, 'tests/assets', 'gltf', 'Foo'), { recursive: true })
    await writeFile(join(directory, 'docs', 'broken.md'), '[dead link](./does-not-exist.md)\n')
    await writeFile(
      join(directory, 'tests/assets', 'gltf', 'Foo', 'upstream-LICENSE.md'),
      '[dead link](./does-not-exist.md)\n',
    )

    const result = checkLinks(directory)

    assert.equal(result.errors.length, 1)
    assert.match(result.errors[0][0], /docs[\\/]broken\.md$/)
    assert.equal(
      result.errors.some((e) => e[0].includes('tests/assets')),
      false,
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('a `:line` or `:line:column` suffix designates a location in the file, not another file', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'trillion3d-check-links-'))
  try {
    await mkdir(join(directory, 'docs'), { recursive: true })
    await writeFile(join(directory, 'docs', 'a.ts'), 'export {};\n')
    await writeFile(
      join(directory, 'docs', 'lignes.md'),
      '[ligne](./a.ts:42) [colonne](./a.ts:42:7) [absent](./b.ts:3)\n',
    )

    const result = checkLinks(directory)

    assert.equal(result.localFileLinks, 3)
    assert.deepEqual(
      result.errors.map((e) => e[1]),
      ['./b.ts:3'],
    )
  } finally {
    await rm(directory, { recursive: true, force: true })
  }
})

test('links decode UTF-8 once and preserve malformed escapes verbatim', () => {
  for (const [encoded, decoded] of [
    ['a%2Fb%20c', 'a/b c'],
    ['%C3%A9', 'é'],
    ['%252F', '%2F'],
    ['a+b', 'a+b'],
    ['', ''],
    ['%E0%A4%A', '%E0%A4%A'],
    ['valid%20then%', 'valid%20then%'],
  ])
    assert.equal(decodeLinkComponent(encoded), decoded)
})

test('the built site: every internal href names a written file or a folder with its index.html', async () => {
  const out = await mkdtemp(join(tmpdir(), 'trillion3d-check-site-links-'))
  try {
    for (const folder of ['en/learn/physics', 'de/learn/physics', 'en/api/World', 'en/assets'])
      await mkdir(join(out, folder), { recursive: true })
    for (const page of ['en/learn/physics', 'de/learn/physics', 'en/api/World'])
      await writeFile(join(out, page, 'index.html'), '<p></p>')
    await writeFile(join(out, 'en/assets/site.css'), '')
    await writeFile(join(out, 'index.html'), '<p></p>')
    await writeFile(
      join(out, 'en/learn/physics/index.html'),
      [
        '<link rel="canonical" href="https://www.trillion3d.com/en/learn/physics/">',
        '<link rel="stylesheet" href="/en/assets/site.css">',
        '<a href="/">home</a> <a href="/en/api/World/">World</a> <a href="../../api/World">up</a>',
        '<a href="/en/api/World/#members">anchor</a> <a href="/en/sandbox/?example=a&amp;b=1">',
        '<a href="#top">self</a> <a href="https://example.com/x/">elsewhere</a>',
        '<a href="mailto:a@b.c">mail</a>',
        // The defect the menu had: a one-word lesson title taken for a symbol.
        '<a href="/en/api/Physics/">Physics</a> <a class="x" href=\'/de/api/Fahrzeuge/\'>',
        '<a href="https://www.trillion3d.com/it/api/Fisica/">Fisica</a>',
        '<a href="/en/assets/missing.js">gone</a>',
      ].join('\n'),
    )
    await mkdir(join(out, 'en/sandbox'), { recursive: true })
    await writeFile(join(out, 'en/sandbox/index.html'), '<a href="/en/learn/physics/">back</a>')

    const result = checkSiteLinks(out, 'https://www.trillion3d.com')

    assert.equal(result.pages, 5)
    assert.deepEqual(
      result.errors.map(([page, href]) => `${page} ${href}`),
      [
        '/en/learn/physics/index.html /en/api/Physics/',
        '/en/learn/physics/index.html /de/api/Fahrzeuge/',
        '/en/learn/physics/index.html https://www.trillion3d.com/it/api/Fisica/',
        '/en/learn/physics/index.html /en/assets/missing.js',
      ],
    )
    assert.equal(result.internalLinks, 12)
  } finally {
    await rm(out, { recursive: true, force: true })
  }
})
