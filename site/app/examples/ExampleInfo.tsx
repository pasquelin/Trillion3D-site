import { clampLowWins } from '#engine/packages/math/src/scalar/reals.ts'
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import {
  ANNOUNCEMENT_MS,
  TOOLTIP_MAX_WIDTH,
  type BannerMessage,
} from '../../examples/kit/bannerMessage.ts'

/** The margin a tooltip keeps from the screen's edges, in pixels. */
const EDGE = 8

/**
 * The "i" button beside an example's title, whose tooltip holds what the example in the demo's
 * frame says: its line of what to do and its announcements, an announcement's own title heading
 * it. A parked example's link to the engine issue it waits for follows the button. The frame
 * sends it all (`examples/kit/banner.ts`, asked with `banner=0`) and draws none of it itself.
 * The tooltip shows while the mouse is over the button or the keyboard's focus on it; a click
 * pins it, Escape hides it until the mouse or the focus comes back; an announcement shows it for
 * a few seconds. Until the frame has something to say, and for an example that says nothing (a
 * chart), the button is absent.
 */
export function ExampleInfo({ label }: { label: string }) {
  const [said, setSaid] = useState<BannerMessage>()
  const [pinned, setPinned] = useState(false)
  const [announcing, setAnnouncing] = useState(false)
  const [dismissed, setDismissed] = useState(false)
  const button = useRef<HTMLButtonElement | null>(null)
  const bubble = useRef<HTMLSpanElement | null>(null)
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const hear = (event: MessageEvent) => {
      const data = event.data as Partial<BannerMessage> | null
      if (event.origin !== location.origin || data?.type !== 'trillion3d:banner') return
      setSaid(data as BannerMessage)
      clearTimeout(timer)
      setAnnouncing(!!data.announced)
      if (data.announced) timer = setTimeout(() => setAnnouncing(false), ANNOUNCEMENT_MS)
    }
    addEventListener('message', hear)
    return () => {
      removeEventListener('message', hear)
      clearTimeout(timer)
    }
  }, [])
  // Escape hides the tooltip wherever the focus is in the page, until the mouse or the focus
  // comes back to the button.
  useEffect(() => {
    const fold = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setPinned(false)
      setAnnouncing(false)
      setDismissed(true)
    }
    addEventListener('keydown', fold)
    return () => removeEventListener('keydown', fold)
  }, [])
  // Centred under the button, the tooltip moves in from a screen edge it would cross; wider than
  // the screen, it starts at the left margin.
  const place = () => {
    const tip = bubble.current
    const at = button.current?.getBoundingClientRect()
    if (!tip || !at) return
    const width = tip.offsetWidth
    const left = clampLowWins(at.left + at.width / 2 - width / 2, EDGE, innerWidth - EDGE - width)
    tip.style.left = `${left - at.left}px`
  }
  const open = pinned || announcing
  useLayoutEffect(place, [said, open, dismissed])
  // A turned phone or a resized window moves the button: the tooltip follows.
  useEffect(() => {
    addEventListener('resize', place)
    return () => removeEventListener('resize', place)
  }, [])
  if (!said) return null
  // The example's title is already the page's: only an announcement's own (a character taken
  // over, a checkpoint) heads the tooltip.
  const named = said.announced ? said.title : ''
  const back = () => setDismissed(false)
  const link = said.waiting && (
    <a className="link text-sm" href={said.waiting.href} target="_blank" rel="noopener">
      {said.waiting.text}
    </a>
  )
  if (!named && !said.line) return link
  const hidden = dismissed && !open
  return (
    <>
      <span
        className={`tooltip tooltip-bottom shrink-0${open ? ' tooltip-open' : ''}${hidden ? ' after:hidden' : ''}`}
        onPointerEnter={back}
        onFocus={back}
      >
        <button
          ref={button}
          type="button"
          className="btn btn-circle btn-soft btn-info btn-sm font-serif italic"
          aria-label={label}
          aria-describedby="example-info"
          aria-pressed={pinned}
          onClick={() => {
            setPinned(!open)
            setAnnouncing(false)
            setDismissed(open)
          }}
        >
          i
        </button>
        <span
          ref={bubble}
          id="example-info"
          role="tooltip"
          className={`tooltip-content text-start${hidden ? ' hidden' : ''}`}
          style={{ '--tt-trans': '0', maxWidth: TOOLTIP_MAX_WIDTH } as CSSProperties}
        >
          {named && <strong className="block">{named}</strong>}
          {said.line}
        </span>
      </span>
      {link}
    </>
  )
}
