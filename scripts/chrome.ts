// Chrome, launched one way for every script of the site that opens a browser: the example
// thumbnails, the coastal city's key art, the first-load measurement and the Install page proof.
//
// A headless launch opens Playwright's Chrome for Testing (`channel: 'chromium'`: the full browser
// in Chrome's new headless mode, installed by `pnpm exec playwright install chromium`): the system
// Chrome launched headless was seen ending on a SIGTERM sent from outside the run about 31 s in,
// whatever launched it, while Chrome for Testing ran on. A visible launch opens the system Chrome
// (`channel: 'chrome'`), the browser readers run. Playwright finds both on Windows, macOS or Linux,
// so no path is written here. Never Playwright's own headless shell: it composites a WebGPU canvas
// it cannot read, and the device is lost right after the first frame. The engine's bench launches
// Chrome the same way (its `bench/runner/harness/chrome.ts`).
import { existsSync } from 'node:fs'
import { chromium, type LaunchOptions } from 'playwright'

/** Throws when Chrome would start under `node --test`: no test of the site opens a browser. */
function assertNoTestRun() {
  if (process.env.NODE_TEST_CONTEXT || process.execArgv.includes('--test'))
    throw new Error('Chrome refused: no test opens a browser.')
}

/**
 * `options` on their Chrome, as the header says: Chrome for Testing headless (Playwright's
 * default), the system Chrome visible; a channel or a browser path given is overridden. A headless
 * launch without Chrome for Testing, looked for at `testing`, is refused, never moved to the
 * system Chrome.
 */
export function chromeLaunchOptions(
  options: LaunchOptions,
  testing = chromium.executablePath(),
): LaunchOptions {
  const headless = options.headless ?? true
  if (headless && !existsSync(testing))
    throw new Error(
      `Chrome refused: Chrome for Testing, which every headless launch opens, is not installed ` +
        `at ${testing}: run pnpm exec playwright install chromium.`,
    )
  return { ...options, channel: headless ? 'chromium' : 'chrome', executablePath: undefined }
}

/** Launches Chrome with the options of `chromium.launch`, on `chromeLaunchOptions`' channel. */
export async function launchChrome(options: LaunchOptions = {}) {
  assertNoTestRun()
  return chromium.launch(chromeLaunchOptions(options))
}
