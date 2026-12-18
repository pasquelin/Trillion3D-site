import { hideable, overlay } from './overlay.ts'
import { isCapture } from './play.ts'
import { waitingLine } from './waiting.ts'
import { exampleId, exampleWord } from './words.ts'

/**
 * The banner over the example, drawn by the example itself at the top of its frame: a small
 * round "i" button beside the example's title, `<id>.title` in its words. The line of what to do,
 * `<id>.banner` — a Content Examples stand's sign, then what it announces: a checkpoint, a time,
 * the microphone it listens to — shows in a card under the button, on hover, on keyboard focus
 * and on a tap; Escape folds it. A real announcement (a title, or a line) opens the card for a
 * few seconds; emptied out (`announce('')`), the banner falls back to the line of what to do.
 * An example parked until the engine draws it keeps, under whatever the banner says, a line
 * naming the engine issue it waits for, linked to it (`waiting.ts`). The page's show/hide of the
 * panels hides it too, and a page opened for a screenshot (`?capture`) never shows it.
 */
const ANNOUNCEMENT_MS = 5000
let said: string | undefined
let card: HTMLElement | undefined
let button: HTMLButtonElement
let heading: HTMLElement
let text: HTMLElement
let details: HTMLElement
let timer: ReturnType<typeof setTimeout> | undefined

/** Opens or folds the card of words, and tells the button which. */
function setOpen(open: boolean) {
  clearTimeout(timer)
  details.hidden = !open
  button.ariaExpanded = String(open)
}

/** The banner's card, built once and kept for every announcement. */
function banner(): HTMLElement {
  if (card) return card
  card = document.createElement('div')
  card.className = 'pointer-events-none absolute'
  card.style.cssText =
    'inset-inline:12px;top:12px;display:flex;flex-direction:column;align-items:center'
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
  details = document.createElement('div')
  details.id = 'example-banner-words'
  details.className = 'pointer-events-auto alert alert-soft alert-info mt-1 max-w-md py-2 text-sm'
  details.role = 'status'
  text = document.createElement('span')
  const words = document.createElement('p')
  words.append(text)
  const waiting = waitingLine(exampleId())
  if (waiting) {
    const link = document.createElement('a')
    link.className = 'link block'
    link.href = waiting.href
    link.target = '_blank'
    link.rel = 'noopener'
    link.textContent = waiting.text
    words.append(link)
  }
  details.append(words)
  button.setAttribute('aria-controls', details.id)
  setOpen(false)
  // The pointer and the keyboard reach the same card; a tap on a touch screen is the click.
  head.addEventListener('pointerenter', (event) => {
    if (event.pointerType === 'mouse') setOpen(true)
  })
  card.addEventListener('pointerleave', (event) => {
    if (event.pointerType === 'mouse' && !card?.matches(':focus-within')) setOpen(false)
  })
  // A press focuses the button, and focus opens the card: the press reads the state before that.
  let openBeforePress: boolean | undefined
  button.addEventListener('pointerdown', () => (openBeforePress = !details.hidden))
  button.addEventListener('focus', () => setOpen(true))
  button.addEventListener('blur', () => setOpen(false))
  button.addEventListener('click', () => {
    setOpen(openBeforePress === undefined ? true : !openBeforePress)
    openBeforePress = undefined
  })
  card.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') setOpen(false)
  })
  card.append(head, details)
  hideable(card)
  return card
}

/** Shows `title` beside the "i" button, and `line` in the card under it; both empty, the
 *  example's own title and line of what to do take their place. A repeat of what it already
 *  shows changes nothing. A title or a line, unlike that fall back, opens the card for a moment. */
export function announce(title: string, line = '') {
  const backToWhatToDo = !title && !line
  const shownTitle = backToWhatToDo ? exampleWord('', 'title') : title
  const shownLine = backToWhatToDo ? exampleWord('', 'banner') : line
  if (!globalThis.document || isCapture(document)) return
  const shown = banner()
  const key = `${shownTitle}\n${shownLine}`
  if (key === said) return
  said = key
  heading.textContent = shownTitle
  heading.hidden = !shownTitle
  button.ariaLabel = shownTitle || 'i'
  text.textContent = shownLine
  overlay().append(shown)
  if (!backToWhatToDo) {
    setOpen(true)
    timer = setTimeout(() => setOpen(false), ANNOUNCEMENT_MS)
  }
}

/** Shows the example's title and line of what to do, once its words are read. */
export const announceWhatToDo = () => announce('')
