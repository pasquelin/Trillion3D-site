import { ANNOUNCEMENT_MS, TOOLTIP_MAX_WIDTH, type BannerMessage } from './bannerMessage.ts'
import { hideable, overlay } from './overlay.ts'
import { isCapture } from './play.ts'
import { waitingLine } from './waiting.ts'
import { exampleId, exampleWord } from './words.ts'

/**
 * The banner of the example: the example's title, `<id>.title` in its words, and its line of what
 * to do, `<id>.banner` — a Content Examples stand's sign, then what it announces: a checkpoint, a
 * time, the microphone it listens to. A parked example adds its link to the engine issue it waits
 * for (`waiting.ts`).
 *
 * In the site's page of the example, which already shows its title (`banner=0`), the frame draws
 * nothing: it sends what it says to the page, which shows it in the tooltip of an "i" button
 * beside its title (`site/app/examples/ExampleInfo.tsx`). Alone, or in the sandbox, the frame
 * draws that button and the title at its top centre — every corner belongs to the kit's cards —
 * and the line in the button's tooltip: shown while the mouse is over the button or the
 * keyboard's focus on it; a click pins it; Escape hides it until the mouse or the focus comes
 * back. A real announcement (a title, or a line) shows it for a few seconds; emptied out
 * (`announce('')`), the banner falls back to the line of what to do. The page's show/hide of the
 * panels hides it too, and a page opened for a screenshot (`?capture`) never shows it.
 */
let said: string | undefined
let tip: HTMLElement
let button: HTMLButtonElement
let heading: HTMLElement
let text: HTMLElement
let spoken: HTMLElement
let waiting: BannerMessage['waiting']
let timer: ReturnType<typeof setTimeout> | undefined
/** What shows the tooltip beyond the mouse and the focus: a press of the button pinning it, an
 *  announcement for a few seconds; and what hides it under them: Escape, until the mouse or the
 *  focus comes back to the button. */
const keep = { pinned: false, announcing: false, dismissed: false }

/** Whether the page around the frame shows the banner itself: the site's page of an example.
 *  Read once, at the first announcement. */
let pageShowsIt = false

/** Shows the tooltip while a pin or an announcement holds it; hides it, even under the mouse or
 *  the focus, once dismissed or with no line to show. */
function show() {
  const empty = !text.textContent
  const open = (keep.pinned || keep.announcing) && !empty
  const hidden = empty || (keep.dismissed && !open)
  tip.classList.toggle('tooltip-open', open)
  tip.classList.toggle('after:hidden', hidden)
  text.classList.toggle('hidden', hidden)
  button.ariaPressed = String(keep.pinned)
}

/** The live region a screen reader hears every announcement in: in the page from the start,
 *  outside the overlay that stays hidden until its stylesheet arrives, and drawn nowhere. */
function liveRegion() {
  spoken = document.createElement('span')
  spoken.role = 'status'
  spoken.style.cssText =
    'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
  document.body.append(spoken)
}

/** The button, its tooltip and the title, built once into the overlay and kept for every
 *  announcement. */
function banner() {
  if (heading) return
  const card = document.createElement('div')
  // Clear of the controls panel at the top end (`controls.ts`, 16rem wide) where it opens; above
  // it in a narrower frame, where it starts folded.
  card.className =
    'pointer-events-none absolute inset-x-3 top-3 z-10 flex flex-col items-center gap-1 sm:inset-x-[17.75rem]'
  // The tooltip hangs from the whole banner, centred in the frame: it never leaves the frame.
  tip = document.createElement('div')
  tip.className = 'tooltip tooltip-bottom pointer-events-auto flex max-w-full items-center gap-2'
  button = document.createElement('button')
  button.type = 'button'
  button.className = 'btn btn-sm btn-circle btn-info font-serif italic'
  button.textContent = 'i'
  text = document.createElement('span')
  text.id = 'example-banner-words'
  text.role = 'tooltip'
  text.className = 'tooltip-content text-start'
  text.style.maxWidth = TOOLTIP_MAX_WIDTH
  button.setAttribute('aria-describedby', text.id)
  heading = document.createElement('strong')
  heading.className = 'min-w-0 truncate rounded-box bg-base-300/80 px-2 py-0.5 text-base'
  tip.append(button, heading, text)
  card.append(tip)
  if (waiting) {
    const link = document.createElement('a')
    link.className = 'link pointer-events-auto rounded-box bg-base-300/80 px-2 text-sm'
    link.href = waiting.href
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = waiting.text
    card.append(link)
  }
  const back = () => {
    keep.dismissed = false
    show()
  }
  tip.addEventListener('pointerenter', back)
  button.addEventListener('focus', back)
  button.addEventListener('click', () => {
    const shown = keep.pinned || keep.announcing
    keep.pinned = !shown
    keep.announcing = false
    keep.dismissed = shown
    show()
  })
  // Escape hides the tooltip wherever the focus is; the example keeps its own use of the key.
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return
    keep.pinned = keep.announcing = false
    keep.dismissed = true
    show()
  })
  hideable(card)
  overlay().append(card)
}

/** Shows `title` beside the "i" button, and `line` in its tooltip; both empty, the example's own
 *  title and line of what to do take their place. A repeat of what it already shows changes
 *  nothing. A title or a line, unlike that fall back, shows the tooltip for a moment. */
export function announce(title: string, line = '') {
  const announced = !!title || !!line
  const shownTitle = announced ? title : exampleWord('', 'title')
  const shownLine = announced ? line : exampleWord('', 'banner')
  if (!globalThis.document || isCapture(document)) return
  const key = `${shownTitle}\n${shownLine}`
  if (key === said) return
  if (said === undefined) {
    waiting = waitingLine(exampleId())
    pageShowsIt = new URLSearchParams(location.search).get('banner') === '0'
    liveRegion()
  }
  said = key
  // Spoken a task later, so a live region just put in the page still reads it as a change.
  setTimeout(() => (spoken.textContent = [shownTitle, shownLine].filter(Boolean).join('. ')))
  if (pageShowsIt) {
    const message: BannerMessage = {
      type: 'trillion3d:banner',
      title: shownTitle,
      line: shownLine,
      waiting,
      announced,
    }
    return parent.postMessage(message, location.origin)
  }
  banner()
  heading.textContent = shownTitle
  heading.hidden = !shownTitle
  button.ariaLabel = shownTitle || 'i'
  text.textContent = shownLine
  clearTimeout(timer)
  keep.announcing = announced
  show()
  if (announced)
    timer = setTimeout(() => {
      keep.announcing = false
      show()
    }, ANNOUNCEMENT_MS)
}

/** Shows the example's title and line of what to do, once its words are read. */
export const announceWhatToDo = () => announce('')
