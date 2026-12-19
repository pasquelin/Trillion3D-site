import { useEffect, useState } from 'react'
import { ANNOUNCEMENT_MS, type BannerMessage } from '../../examples/kit/bannerMessage.ts'

/**
 * The "i" button beside an example's title, whose tooltip holds what the example in the demo's
 * frame says: its line of what to do, its announcements, the engine issue a parked one waits
 * for. The frame sends it (`examples/kit/banner.ts`, asked with `banner=0`) and draws none
 * itself. The tooltip shows while the mouse is over the button or the keyboard's focus on it; a
 * click pins it, Escape folds it; an announcement shows it for a few seconds. Until the frame has
 * said something, and for an example with nothing to say (a chart), the button is absent.
 */
export function ExampleInfo({ title, label }: { title: string; label: string }) {
  const [said, setSaid] = useState<BannerMessage>()
  const [pinned, setPinned] = useState(false)
  const [announcing, setAnnouncing] = useState(false)
  // Escape hides the tooltip even under the mouse or the focus, until they leave the button.
  const [dismissed, setDismissed] = useState(false)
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
  const open = pinned || announcing
  // Escape hides the tooltip wherever the focus is in the page.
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
  if (!said || (!said.line && !said.waiting)) return null
  // An announcement's own title (a character taken over, a check refused) heads the tooltip; the
  // example's title is already the page's.
  const named = said.title !== title ? said.title : ''
  const hidden = dismissed && !open
  return (
    <span
      className={`tooltip tooltip-bottom shrink-0${open ? ' tooltip-open' : ''}${hidden ? ' after:hidden' : ''}`}
      onPointerLeave={() => setDismissed(false)}
      onBlur={() => setDismissed(false)}
    >
      <button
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
        id="example-info"
        role="tooltip"
        className={`tooltip-content max-w-xs text-start${hidden ? ' hidden' : ''}`}
      >
        {named && <strong className="block">{named}</strong>}
        {said.line}
        {said.waiting && <span className="block">{said.waiting}</span>}
      </span>
    </span>
  )
}
