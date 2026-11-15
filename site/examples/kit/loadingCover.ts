import { saturate } from '#engine/packages/math/src/scalar/reals.ts'
import { COVER_STYLE } from './coverStyle.ts'
import { make } from './dom.ts'
import type { Engine } from './engineTypes.ts'
import { overlay } from './overlay.ts'
import { isCapture } from './play.ts'
import { exampleWord, kitWord } from './words.ts'

/**
 * A game's loading screen, as a game has one: up from the page's first lines, before its world is
 * made, over the whole frame — the game's key art full-bleed, its title, a bar and the step under
 * way — until the world's first view is ready, then faded out over the live world. While it hides
 * the canvas the world draws next to nothing (`hold`), and its first view is made ready behind it
 * (`ready`): drawing given back, the pages that view reads streamed, then its first settled image,
 * as the engine's reader of why each image is drawn or held tells it (`world.diagnostic.why`),
 * each wait bounded.
 *
 * Its steps are the page's, in order, each weighing its share of the bar, the last two `pages` and
 * `frames`, which `ready` runs. A step's words are the example's `<id>.loading.<step>`, else the
 * kit's `kit.loading.<step>`. Opened for a capture (`?capture`), it draws nothing but runs all the
 * same, and says where the first view stands on the document's element once `ready` is through:
 * `data-first-view`, `settled` or `unsettled`.
 */

/** How many frames a second the world draws while the cover hides it. */
const COVERED_FRAME_RATE = 2
/** The longest `ready` waits for the first view's pages, then for its first settled image, ms. */
const PAGES_WAIT_MS = 20_000,
  SETTLE_WAIT_MS = 10_000
/** How often the reader of why is read while a settled image is awaited, ms. */
const READ_EVERY_MS = 100
/** How long the cover takes to fade out, ms: its style's transition. */
const FADE_MS = 900
/** A count that may still grow — the files a load has asked so far — is read against a few more
 *  than it says, so that its first files do not fill their step. */
const STILL_ASKED = 4

/** The verdicts of an image its view settled on: held to the bit, or the last image of the view's
 *  establishment. */
const SETTLED = new Set<string>(['still', 'noiseFinal'])
/** The verdicts of an image drawn and shown. */
const SHOWN = new Set<string>(['drawn', 'swapped'])

/** Whether `image` is the main view's and settled: held still, the last of the view's
 *  establishment, or drawn and shown with no work left unsettled and its temporal history no
 *  longer converging. An image held on an answer the device owes — a program, targets — is not. */
export const settledImage = ({ role, verdict, reasons, term }: Engine.WhyImage) =>
  role === 'main' &&
  (SETTLED.has(verdict) || (SHOWN.has(verdict) && !reasons.length && term !== 'taaConverging'))

/** The bar's share once step `step` of `weights` is `share` done. */
export function barShare(weights: readonly number[], step: number, share: number) {
  let before = 0,
    all = 0
  weights.forEach((weight, k) => {
    all += weight
    if (k < step) before += weight
  })
  return all > 0 ? (before + (weights[step] ?? 0) * saturate(share)) / all : 0
}

/** The share of its step a job's progress (`JobProgress`) says is done: `completed` of a `total`
 *  that may still grow; `null` for an event that counts none of the step's work — no count, or a
 *  file's own bytes (`bytes`). */
export function progressShare({ phase, completed, total }: Engine.JobProgress) {
  if (phase === 'bytes' || completed === undefined || typeof total !== 'number' || !(total > 0))
    return null
  return completed / (total + STILL_ASKED)
}

/**
 * Has `world` draw next to nothing while the cover hides it: `COVERED_FRAME_RATE` frames a second,
 * its loads, streaming and compiles going on; what it returns gives the world its own rate back.
 * The lever is the world's documented frame cap (`maxFrameRate`), one write each way.
 */
function holdDrawing(world: Pick<Engine.World, 'maxFrameRate'>) {
  const own = world.maxFrameRate
  world.maxFrameRate = COVERED_FRAME_RATE
  return () => void (world.maxFrameRate = own)
}

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms))

/** Whether `work` settles within `waitMs`: no timer is left behind either way. */
async function within(work: Promise<unknown>, waitMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<boolean>((done) => (timer = setTimeout(done, waitMs, false)))
  try {
    return await Promise.race([work.then(() => true), late])
  } finally {
    clearTimeout(timer)
  }
}

/** Resolves true once `world`'s main view draws a settled image (`settledImage`), false past
 *  `waitMs` or once the reader closes. */
async function firstSettled(world: Pick<Engine.World, 'diagnostic'>, waitMs: number) {
  const reader = await world.diagnostic.why.open(),
    until = performance.now() + waitMs
  try {
    for (;;) {
      const seen = reader.read()
      if (seen?.images.some(settledImage)) return true
      if (!seen || performance.now() > until) return false
      await pause(READ_EVERY_MS)
    }
  } finally {
    reader.close()
  }
}

/** Resolves once what the cover says now is painted: a task after the next frame's paint. */
const painted = () =>
  new Promise<void>((done) =>
    // Run in Node, with no frames, it resolves at once.
    typeof requestAnimationFrame === 'function'
      ? requestAnimationFrame(() => setTimeout(done, 0))
      : done(),
  )

/** A step's words: the example's, else the kit's. */
const stepWord = (id: string) => exampleWord('', 'loading', id) || kitWord('loading', id)

/** The cover's elements: in the kit's layer over a menu made later, which puts itself first,
 *  and under the panels; for a capture, made and drawn nowhere. */
function coverElements(art: string, capture: boolean) {
  const cover = make('div', 'trillion3d-cover'),
    track = make('div', 'trillion3d-cover-bar'),
    bar = make('i'),
    line = make('p')
  for (const [name, value] of [
    ['role', 'progressbar'],
    ['aria-valuemin', '0'],
    ['aria-valuemax', '100'],
  ])
    track.setAttribute(name, value)
  line.setAttribute('aria-live', 'polite')
  track.append(bar)
  cover.append(make('h1', '', exampleWord(document.title, 'game', 'title')), track, line)
  if (capture) return { cover, track, bar, line }
  cover.style.backgroundImage = `url(${JSON.stringify(art)})`
  const layer = overlay(),
    style = make('style')
  style.textContent = COVER_STYLE
  ;(layer.getRootNode() as ShadowRoot).prepend(style)
  layer.prepend(cover)
  return { cover, track, bar, line }
}

/** What a loading screen shows and in what order. */
export interface CoverSpec {
  /** The key art's address: a still of the game the engine drew, behind the rest, full-bleed. */
  art: string
  /** The steps, in order, each with its weight on the bar; the last two `pages` and `frames`. */
  steps: Record<string, number>
}

/**
 * Puts the loading screen up over the page at once (`CoverSpec`).
 * @returns Its switches: `at` a step, `heard` a job's progress within it, `hold` a world while it
 * covers it, `ready` its first view, and `lift` the cover away.
 */
export function loadingCover({ art, steps }: CoverSpec) {
  const ids = Object.keys(steps),
    weights = Object.values(steps),
    capture = isCapture(document)
  const { cover, track, bar, line } = coverElements(art, capture)
  let step = 0,
    share = 0,
    shown = 0,
    release: (() => void) | null = null
  const draw = () => {
    shown = Math.max(shown, barShare(weights, step, share))
    bar.style.width = `${shown * 100}%`
    track.setAttribute('aria-valuenow', String(Math.round(shown * 100)))
  }
  /** Starts step `id`, `done` of it done; resolves once the cover shows it. */
  const at = (id: string, done = 0) => {
    const k = ids.indexOf(id)
    if (k < 0) throw new Error(`The loading screen has no step "${id}" (${ids.join(', ')})`)
    ;[step, share] = [k, done]
    line.textContent = stepWord(id)
    draw()
    return painted()
  }
  /** Hears a job's progress (`onProgress`): its count, within the current step. */
  const heard = (event: Engine.JobProgress) => {
    const part = progressShare(event)
    if (part === null || part <= share) return
    share = part
    draw()
  }
  return {
    at,
    heard,
    /** Has `world` draw next to nothing until `ready` (`holdDrawing`). */
    hold(world: Pick<Engine.World, 'maxFrameRate'>) {
      release ??= holdDrawing(world)
    },
    /** Readies `world`'s first view behind the cover: drawing given back, the pages it reads
     *  (`pages`), then its first settled image (`frames`), each wait bounded.
     *  @returns Whether it settled within its wait. */
    async ready(world: Pick<Engine.World, 'awaitPages' | 'diagnostic'>) {
      release?.()
      release = null
      await at('pages')
      await within(world.awaitPages({ onProgress: heard }), PAGES_WAIT_MS)
      await at('frames')
      const settled = await firstSettled(world, SETTLE_WAIT_MS)
      void at('frames', 1)
      document.documentElement.dataset.firstView = settled ? 'settled' : 'unsettled'
      return settled
    },
    /** Fades the cover out over what it hid, then takes it away. */
    async lift() {
      cover.classList.add('trillion3d-lifted')
      if (!capture) await pause(FADE_MS)
      cover.remove()
    },
  }
}
