// The one Chrome launcher picks its Chrome by the launch alone: Chrome for Testing headless, the
// system Chrome visible, and refuses a headless launch without Chrome for Testing instead of moving
// it to the system Chrome. No browser is opened here: only the launch options are read.
import assert from 'node:assert/strict'
import test from 'node:test'
import { join } from 'node:path'
import { chromeLaunchOptions } from './chrome.ts'

/** A file that exists, standing for an installed Chrome for Testing, and one that does not. */
const installed = process.execPath,
  missing = join(import.meta.dirname, 'absent-chrome-for-testing')

test('a headless launch opens Chrome for Testing, a visible one the system Chrome', () => {
  for (const headless of [true, undefined])
    assert.equal(chromeLaunchOptions({ headless }, installed).channel, 'chromium', `${headless}`)
  assert.equal(chromeLaunchOptions({ headless: false }, missing).channel, 'chrome')
})

test('a channel or a browser path given is overridden', () => {
  const options = chromeLaunchOptions(
    { headless: true, channel: 'msedge', executablePath: '/elsewhere', args: ['--a'] },
    installed,
  )
  assert.deepEqual(options, {
    headless: true,
    channel: 'chromium',
    executablePath: undefined,
    args: ['--a'],
  })
})

test('a headless launch without Chrome for Testing is refused, naming its install', () => {
  assert.throws(
    () => chromeLaunchOptions({ headless: true }, missing),
    /Chrome refused: .*pnpm exec playwright install chromium/,
  )
})
