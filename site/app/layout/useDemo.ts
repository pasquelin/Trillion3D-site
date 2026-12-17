import { useEffect, useRef, useState } from 'react'

/** What the demo page tells the example in its frame: show or hide its controls panel; whether
 *  the page shows the frame at all, which a hidden one honours as a hidden document
 *  (`examples/kit/hostVisibility.ts`). */
interface FrameMessage {
  type: 'trillion3d:controls' | 'trillion3d:visible'
  visible: boolean
}

/** Tells the example in `frame`, when it has one, a `FrameMessage`. */
const tell = (frame: HTMLIFrameElement | null, type: FrameMessage['type'], visible: boolean) => {
  const message: FrameMessage = { type, visible }
  frame?.contentWindow?.postMessage(message, location.origin)
}

/** The example as its reader wrote it: without the lines the published copy adds for the site
 *  alone (`scripts/docs/site.ts`), its robots tag and its framed measurement, which a reader who
 *  copies the code must not carry into a page of their own. */
const readerSource = (page: string) =>
  page
    .replace(/^[ \t]*<meta name="robots" content="noindex, indexifembedded" \/>\n/m, '')
    .replace(/^[ \t]*<script>if \(self === top\) \{.*<\/script>\n/m, '')

/**
 * The state of one live demo: the example's source, read for the Code modal and the sandbox, or
 * whether reading it failed; each run of the frame numbered, so a restart remounts it; whether
 * the example's controls panel is shown. The frame is told whether the page shows it (`shown`):
 * a demo in a tab not chosen draws nothing.
 */
export function useDemo(file: string, shown = true) {
  const [source, setSource] = useState('')
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [run, setRun] = useState(0)
  const [loadedRun, setLoadedRun] = useState(-1)
  const [controls, setControls] = useState(true)
  const frame = useRef<HTMLIFrameElement | null>(null)
  useEffect(() => {
    const request = new AbortController()
    setFailed(false)
    fetch(file, { signal: request.signal })
      .then((response) => (response.ok ? response.text() : Promise.reject(response.status)))
      .then((page) => setSource(readerSource(page)))
      .catch(() => {
        if (!request.signal.aborted) setFailed(true)
      })
    return () => request.abort()
  }, [file, attempt])
  const post = (visible: boolean) => tell(frame.current, 'trillion3d:controls', visible)
  // A frame already loaded hears each change; one still loading hears the state once loaded.
  useEffect(() => {
    tell(frame.current, 'trillion3d:visible', shown)
  }, [shown])
  return {
    frame,
    source,
    failed,
    run,
    pending: !failed && loadedRun !== run,
    controls,
    /** The frame finished loading run `count`: it gets the panel's current state. */
    loaded: (count: number) => {
      setLoadedRun(count)
      post(controls)
      tell(frame.current, 'trillion3d:visible', shown)
    },
    restart: () => setRun((count) => count + 1),
    /** Reads the example again after a failure, and runs it anew. */
    retry: () => {
      setAttempt((count) => count + 1)
      setRun((count) => count + 1)
    },
    toggleControls: () => {
      setControls(!controls)
      post(!controls)
    },
  }
}
