import { hideable, overlay } from './overlay.ts'
import { isCapture } from './play.ts'
import { waitingLine } from './waiting.ts'
import { exampleId, exampleWord } from './words.ts'

/**
 * The banner over the example, drawn by the example itself at the top of its frame: a small
 * round "i" button beside the example's title, `<id>.title` in its words. The line of what to do,
 * `<id>.banner` — a Content Examples stand's sign, then what it announces: a checkpoint, a time,
 * the microphone it listens to — shows in a card under the button while the mouse is over
 * them; a click, a tap or a key on the button pins it open or folds it; Escape folds it. A real
 * announcement (a title, or a line) opens the card for a few seconds; emptied out
 * (`announce('')`), the banner falls back to the line of what to do.
 * An example parked until the engine draws it keeps, under whatever the banner says, a line
 * naming the engine issue it waits for, linked to it (`waiting.ts`). The page's show/hide of the
 * panels hides it too, and a page opened for a screenshot (`?capture`) never shows it.
 */
/** How long an announcement keeps the card open. */
const ANNOUNCEMENT_MS = 5000
/** How long the mouse may cross the empty space between the button and the card. */
const CROSSING_MS = 250
let said: string | undefined
let card: HTMLElement | undefined
let button: HTMLButtonElement
let heading: HTMLElement
let text: HTMLElement
let details: HTMLElement
let spoken: HTMLElement
let waits = false
let timer: ReturnType<typeof setTimeout> | undefined
let leaving: ReturnType<typeof setTimeout> | undefined
/** What keeps the card open: the mouse over the button or the card, the keyboard's focus in the
 *  card, a press of the button (a click, a tap, a key) pinning it, an announcement for a few
 *  seconds. */
const keep = { hover: new Set<HTMLElement>(), focus: false, pinned: false, announcing: false }

/** Whether the card has words to show: a line, or the line naming the issue it waits for. */
const hasWords = () => !!text.textContent || waits

/** Opens the card while something keeps it open and it has words to show; tells the button. */
function show() {
  const open = (keep.hover.size > 0 || keep.focus || keep.pinned || keep.announcing) && hasWords()
  details.hidden = !open
  button.ariaExpanded = String(open)
}

/** The mouse over `part` keeps the card open; a touch's pointer leaves no hover behind. */
function hovers(part: HTMLElement) {
  part.addEventListener('pointerenter', (event) => {
    if (event.pointerType !== 'mouse') return
    clearTimeout(leaving)
    keep.hover.add(part)
    show()
  })
  // A moment's grace, so the mouse can cross, even on a slant, to the other part.
  part.addEventListener('pointerleave', () => {
    keep.hover.delete(part)
    clearTimeout(leaving)
    leaving = setTimeout(show, CROSSING_MS)
  })
}

/** The banner's card, built once into the overlay and kept for every announcement. */
function banner() {
  if (card) return
  card = document.createElement('div')
  card.className = 'pointer-events-none absolute inset-x-3 top-3 flex flex-col items-center'
  const head = document.createElement('div')
  head.className =
    'pointer-events-auto flex items-center gap-2 rounded-box bg-base-300/80 py-1 ps-1 pe-3'
  button = document.createElement('button')
  button.type = 'button'
  button.className = 'btn btn-sm btn-circle btn-info font-serif italic'
  button.textContent = 'i'
  heading = document.createElement('strong')
  heading.className = 'text-base'
  head.append(button, heading)
  // The card's top padding fills the gap under the button: the mouse crosses it still hovering.
  details = document.createElement('div')
  details.id = 'example-banner-words'
  details.className = 'pointer-events-auto max-w-md pt-1'
  const words = document.createElement('div')
  words.className = 'alert alert-soft alert-info py-2 text-sm'
  text = document.createElement('span')
  const line = document.createElement('p')
  line.append(text)
  const waiting = waitingLine(exampleId())
  if (waiting) {
    waits = true
    const link = document.createElement('a')
    link.className = 'link block'
    link.href = waiting.href
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = waiting.text
    line.append(link)
  }
  words.append(line)
  details.append(words)
  button.setAttribute('aria-controls', details.id)
  hovers(head)
  hovers(details)
  // A press folds a card open by a pin or an announcement, and pins one closed or only hovered.
  const fold = () => {
    // The focus in the card goes back to the button before the card hides it.
    if (keep.focus) button.focus()
    keep.focus = keep.pinned = keep.announcing = false
    keep.hover.clear()
    show()
  }
  // Only the keyboard's focus holds the card: a mouse click on its link leaves with the mouse.
  details.addEventListener('focusin', (event) => {
    keep.focus = (event.target as Element).matches(':focus-visible')
  })
  details.addEventListener('focusout', (event) => {
    // The window losing the focus (a new tab, another app) keeps it on the link for its return.
    if (!event.relatedTarget && !document.hasFocus()) return
    keep.focus = details.contains(event.relatedTarget as Node | null)
    show()
  })
  button.addEventListener('click', () => {
    const held = keep.pinned || keep.announcing || keep.hover.size === 0
    if (!details.hidden && held) return fold()
    keep.pinned = hasWords()
    show()
  })
  // Escape folds an open card wherever the focus is; the example keeps its own use of the key.
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !details.hidden) fold()
  })
  card.append(head, details)
  hideable(card)
  overlay().append(card)
  // A screen reader hears every announcement here: in the page from the start, outside the
  // overlay that stays hidden until its stylesheet arrives, and drawn nowhere.
  spoken = document.createElement('span')
  spoken.role = 'status'
  spoken.style.cssText =
    'position:fixed;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap'
  document.body.append(spoken)
}

/** Shows `title` beside the "i" button, and `line` in the card under it; both empty, the
 *  example's own title and line of what to do take their place. A repeat of what it already
 *  shows changes nothing. A title or a line, unlike that fall back, opens the card for a moment. */
export function announce(title: string, line = '') {
  const backToWhatToDo = !title && !line
  const shownTitle = backToWhatToDo ? exampleWord('', 'title') : title
  const shownLine = backToWhatToDo ? exampleWord('', 'banner') : line
  if (!globalThis.document || isCapture(document)) return
  banner()
  const key = `${shownTitle}\n${shownLine}`
  if (key === said) return
  said = key
  heading.textContent = shownTitle
  heading.hidden = !shownTitle
  button.ariaLabel = shownTitle || 'i'
  text.textContent = shownLine
  clearTimeout(timer)
  keep.announcing = !backToWhatToDo
  show()
  // Spoken a task later, so a live region just put in the page still reads it as a change.
  timer = setTimeout(() => {
    spoken.textContent = [shownTitle, shownLine].filter(Boolean).join('. ')
    if (!keep.announcing) return
    timer = setTimeout(() => {
      keep.announcing = false
      show()
    }, ANNOUNCEMENT_MS)
  })
}

/** Shows the example's title and line of what to do, once its words are read. */
export const announceWhatToDo = () => announce('')
