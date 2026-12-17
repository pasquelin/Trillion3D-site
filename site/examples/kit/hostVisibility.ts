/**
 * Whether the hosting page shows this frame. A page that keeps the frame but hides it (the
 * example's page on another of its tabs) posts `{ type: 'trillion3d:visible', visible }`; the kit
 * honours it as the browser honours a hidden document, which a frame hidden by its host never
 * becomes: no display frame runs (`requestAnimationFrame` holds its callbacks till the frame shows
 * again), so the world draws nothing, and a game pauses (`play.ts`).
 */

/** The part of `window` the hold patches: its display frames. */
export interface FrameView {
  requestAnimationFrame(callback: FrameRequestCallback): number
  cancelAnimationFrame(id: number): void
}

/** The hold on one view's display frames: `hide` holds every callback due, `show` runs them on the
 *  next display frame. */
export function holdFrames(view: FrameView) {
  const request = view.requestAnimationFrame.bind(view)
  const cancel = view.cancelAnimationFrame.bind(view)
  // The callbacks due while hidden, by the id their request returned: a cancel still finds them.
  const held = new Map<number, FrameRequestCallback>()
  let hidden = false
  view.requestAnimationFrame = (callback) => {
    const id = request((time) => (hidden ? held.set(id, callback) : callback(time)))
    return id
  }
  view.cancelAnimationFrame = (id) => {
    held.delete(id)
    cancel(id)
  }
  // Shown again, the held callbacks run on the next display frame, unless hidden by then.
  const release = (time: number) => {
    if (hidden) return
    const due = [...held.values()]
    held.clear()
    for (const callback of due) callback(time)
  }
  return {
    get hidden() {
      return hidden
    },
    set hidden(now: boolean) {
      if (now === hidden) return
      hidden = now
      if (!now && held.size) request(release)
    },
  }
}

/** The page's own hold, and what hears it change: a page, not a test importing the kit in Node. */
const hold =
  typeof requestAnimationFrame === 'function' ? holdFrames(globalThis as FrameView) : undefined
const listeners = new Set<() => void>()

/** Whether the hosting page hides this frame. */
export const hiddenByHost = () => hold?.hidden ?? false

/** Calls `listener` whenever the hosting page shows or hides this frame. */
export function onHostVisibility(listener: () => void) {
  listeners.add(listener)
}

// Listened for from the kit's import, before the example makes its world.
globalThis.addEventListener?.('message', (event: MessageEvent) => {
  const data = event.data as { type?: unknown; visible?: unknown } | null
  if (!hold || event.source !== parent || data?.type !== 'trillion3d:visible') return
  const hidden = !data.visible
  if (hidden === hold.hidden) return
  hold.hidden = hidden
  for (const listener of listeners) listener()
})
