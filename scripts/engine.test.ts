import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { dropPlainFolder } from './engine.ts'

test('a folder left where the engine now has a submodule is removed, a submodule is kept', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'site-engine-'))
  t.after(() => rm(root, { recursive: true, force: true }))
  const left = join(root, 'left'),
    submodule = join(root, 'submodule')
  await mkdir(join(left, 'JoltPhysics'), { recursive: true })
  await writeFile(join(left, 'JoltPhysics', 'built'), '')
  await mkdir(submodule)
  await writeFile(join(submodule, '.git'), 'gitdir: elsewhere')
  for (const folder of [left, submodule, join(root, 'absent')]) await dropPlainFolder(folder)
  assert.equal(existsSync(left), false)
  assert.equal(existsSync(join(submodule, '.git')), true)
})
