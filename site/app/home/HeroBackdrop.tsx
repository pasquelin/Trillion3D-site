import { useEffect, useRef, useState } from 'react'
import { backdropOf } from './backdropScene.ts'
import { hasWebGPU, loadEngine, useBright } from './enginePage.ts'

/** The backdrop's frames a second at most: an ambience, not a demo, it leaves the GPU room. */
const FRAME_RATE = 30
/** Whether this browser may draw the backdrop: motion welcome, data not saved, and WebGPU. */
async function mayDraw() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return false
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection
  if (connection?.saveData) return false
  return hasWebGPU()
}

/**
 * The hero's moving background, drawn by the engine itself: a calm gradient of the hero's colour
 * first — all a reader sees without WebGPU, with reduced motion or with data saved —, then once the
 * page has loaded and the browser rests, the engine's backdrop fading in over it, in the theme's
 * colours. It draws only while
 * it shows: off the screen, in a hidden tab or while `paused`, it stops; leaving, it frees the GPU.
 */
export function HeroBackdrop({ paused }: { paused: boolean }) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const bright = useBright()
  const [drawn, setDrawn] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const wakeRef = useRef<() => void>(() => undefined)
  useEffect(() => {
    const host = canvas.current
    if (!host) return
    let disposed = false
    let backdrop: ReturnType<typeof backdropOf> | undefined
    let frame = 0
    let last = 0
    let seconds = 0
    let onScreen = false
    let shown = false
    const loop = (now: number) => {
      frame = 0
      if (!backdrop || disposed || !onScreen || document.hidden || pausedRef.current) return
      const elapsed = last ? (now - last) / 1000 : 0
      if (!last || elapsed >= 1 / FRAME_RATE) {
        seconds += Math.min(elapsed, 0.1)
        last = now
        backdrop.draw(seconds)
        if (!shown) setDrawn((shown = true))
      }
      frame = requestAnimationFrame(loop)
    }
    const wake = () => {
      last = 0
      if (!frame) frame = requestAnimationFrame(loop)
    }
    wakeRef.current = wake
    const watcher = new IntersectionObserver(([entry]) => {
      onScreen = entry.isIntersecting
      wake()
    })
    watcher.observe(host)
    document.addEventListener('visibilitychange', wake)
    void (async () => {
      const engine = await loadEngine(mayDraw)
      if (disposed || !engine) return
      backdrop = backdropOf(engine, host, bright)
      wake()
    })().catch((error: unknown) => console.warn('The home backdrop could not start:', error))
    return () => {
      disposed = true
      cancelAnimationFrame(frame)
      watcher.disconnect()
      document.removeEventListener('visibilitychange', wake)
      backdrop?.dispose()
      setDrawn(false)
    }
  }, [bright])
  // A pause lifted starts the loop again.
  useEffect(() => {
    if (!paused) wakeRef.current()
  }, [paused])
  return (
    <div aria-hidden="true" className="absolute inset-0 -z-20 overflow-hidden">
      <div className="absolute inset-0 bg-radial-[at_70%_40%] from-primary/15 via-transparent to-transparent" />
      {/* A new canvas for each theme: the backdrop is drawn again, in the theme's colours. */}
      <canvas
        key={String(bright)}
        ref={canvas}
        className={`absolute inset-0 h-full w-full transition-opacity duration-1000 ${drawn ? 'opacity-100' : 'opacity-0'}`}
      />
    </div>
  )
}
