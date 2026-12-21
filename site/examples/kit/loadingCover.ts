import { COVER_STYLE } from './coverStyle.ts'
import { make } from './dom.ts'
import type { Engine } from './engineTypes.ts'
import { overlay } from './overlay.ts'
import { isCapture } from './play.ts'
import { exampleWord, fill, loadingWords } from './words.ts'

/**
 * A game's loading screen, as a game has one: up from the page's first lines, before its world is
 * made, over the whole frame — the game's key art full-bleed, its title, a bar, the share done and
 * the step under way — until the world's first image is shown, then faded out over the live world.
 * It is the engine's loading indicator drawn the game's way: the world is made without the
 * engine's own (`loadingIndicator: false`), and the cover says what the world says it waits for
 * (`world.loading`, `world.onLoading`) — its bar the share of the whole opening done (`progress`),
 * its line the step under way in the page's language (`kit.loadingIndicator.<step>`), else the
 * engine's English. It counts no time: it lifts when the world's opening is over, and says a fault
 * for as long as it stands. While it hides the canvas before the page's world is
 * whole, the world draws no image (`hold`). Opened for a capture (`?capture`), it draws
 * nothing but runs all the same, and says on the document's element its line
 * (`data-cover-line`) and that the opening is over (`data-first-view="shown"`).
 */

/** How long the cover takes to fade out, ms: its style's transition. */
const FADE_MS = 900

/** What the cover's line says of `loading` with the page's words `given` (`loadingWords`): the
 *  fault that stopped the opening, else the step under way, in the page's words where it has them,
 *  else the engine's; empty when nothing is waited for. */
export function loadingLine(
  { step, words, fault }: Pick<Engine.WorldLoading, 'step' | 'words' | 'fault'>,
  given: Engine.LoadingWords,
) {
  if (fault) return fill(given.fault ?? '{message} ({code})', { ...fault })
  return (step && given[step]) || words
}

/**
 * Has `world` draw no image while the page still builds it, its loads, streaming and compiles going
 * on at its own rate; what it returns gives the world its drawing back. The lever is the world's
 * documented switch (`drawing`): an image withheld keeps the opening under way (`opening`), so no
 * frame of a world half built ends it. One write each way.
 */
function holdDrawing(world: Pick<Engine.World, 'drawing'>) {
  const own = world.drawing
  world.drawing = false
  return () => void (world.drawing = own)
}

/** Resolves with `world.loading` once the world's opening is over: its first image shown, no fault
 *  standing — as the engine's own wait (`whenFirstImageShown`). A fault does not end the wait: the
 *  engine takes it away at the next frame drawn or a new opening, and the cover says it meanwhile. */
export const opened = (world: Pick<Engine.World, 'loading' | 'onLoading'>) =>
  new Promise<Engine.WorldLoading>((done) => {
    const isOver = ({ opening, fault }: Engine.WorldLoading) => !opening && !fault
    if (isOver(world.loading)) return done(world.loading)
    const unheard = world.onLoading((state) => {
      if (!isOver(state)) return
      unheard()
      done(state)
    })
  })

/** The cover's elements: in the kit's layer over a menu made later, which puts itself first,
 *  and under the panels; for a capture, made and drawn nowhere. */
function coverElements(art: string, capture: boolean) {
  const cover = make('div', 'trillion3d-cover'),
    track = make('div', 'trillion3d-cover-bar'),
    bar = make('i'),
    share = make('span', 'trillion3d-cover-share'),
    line = make('p')
  for (const [name, value] of [
    ['role', 'progressbar'],
    ['aria-valuemin', '0'],
    ['aria-valuemax', '100'],
  ])
    track.setAttribute(name, value)
  line.setAttribute('aria-live', 'polite')
  track.append(bar)
  cover.append(make('h1', '', exampleWord(document.title, 'game', 'title')), track, share, line)
  const parts = { cover, track, bar, share, line }
  if (capture) return parts
  cover.style.backgroundImage = `url(${JSON.stringify(art)})`
  const layer = overlay(),
    style = make('style')
  style.textContent = COVER_STYLE
  ;(layer.getRootNode() as ShadowRoot).prepend(style)
  layer.prepend(cover)
  return parts
}

/** What a loading screen shows. */
export interface CoverSpec {
  /** The key art's address: a still of the game the engine drew, behind the rest, full-bleed. */
  art: string
}

/**
 * Puts the loading screen up over the page at once (`CoverSpec`).
 * @returns Its switches: `hold` a world while the page builds it, `ready` once it is built, and
 * `lift` the cover away.
 */
export function loadingCover({ art }: CoverSpec) {
  const capture = isCapture(document)
  const { cover, track, bar, share, line } = coverElements(art, capture)
  const percent = new Intl.NumberFormat(document.documentElement.lang || undefined, {
    style: 'percent',
  })
  let release: (() => void) | null = null,
    unheard: (() => void) | null = null
  /** Whether the line says a fault: an empty word after it clears it. */
  let faultSaid = false
  /** Says where `loading` stands: the bar and the share at its progress, the line at its step. */
  const show = (loading: Engine.WorldLoading) => {
    bar.style.width = `${loading.progress * 100}%`
    track.setAttribute('aria-valuenow', String(Math.round(loading.progress * 100)))
    share.textContent = percent.format(loading.progress)
    const said = loadingLine(loading, loadingWords())
    // A fault said goes once it is gone; the last step said stays through the fade the end of the
    // opening starts, when the world says nothing more.
    if (said) line.textContent = said
    else if (faultSaid) line.textContent = ''
    faultSaid = loading.fault !== null
    // A capture's cover is drawn nowhere: its line is said on the document, which the capture
    // reads when the opening never ends (`coastal-city-key-art.ts`).
    if (capture) document.documentElement.dataset.coverLine = said
  }
  return {
    /** Follows `world`'s loading on the cover, and has it draw no image until `ready`
     *  (`holdDrawing`). */
    hold(world: Pick<Engine.World, 'drawing' | 'loading' | 'onLoading'>) {
      release ??= holdDrawing(world)
      unheard ??= world.onLoading(show)
      show(world.loading)
    },
    /** Gives `world` its drawing back, the page's world built, and waits for its opening to be
     *  over: its first image shown, no fault standing (`opened`). */
    async ready(world: Pick<Engine.World, 'loading' | 'onLoading'>) {
      release?.()
      release = null
      await opened(world)
      document.documentElement.dataset.firstView = 'shown'
    },
    /** Fades the cover out over what it hid, then takes it away. */
    async lift() {
      unheard?.()
      unheard = null
      cover.classList.add('trillion3d-lifted')
      if (!capture) await new Promise((done) => setTimeout(done, FADE_MS))
      cover.remove()
    },
  }
}
