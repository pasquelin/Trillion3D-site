import { useEffect, useState } from 'react'
import { ENGINE_URL } from './backdropScene.ts'
import type { EngineModule } from './backdropScene.ts'

/** How long after the page has loaded the engine may start, when the browser stays busy. */
const IDLE_TIMEOUT = 2000

/** Resolves once the page has loaded and the browser is idle, or after `IDLE_TIMEOUT`: the engine
 *  never competes with the page's first paint. */
const afterLoad = () =>
  new Promise<void>((resolve) => {
    const idle = () =>
      'requestIdleCallback' in window
        ? requestIdleCallback(() => resolve(), { timeout: IDLE_TIMEOUT })
        : setTimeout(resolve, IDLE_TIMEOUT)
    if (document.readyState === 'complete') idle()
    else addEventListener('load', idle, { once: true })
  })

let gpu: Promise<boolean> | undefined

/** Whether this browser has a WebGPU adapter for the engine to draw with: asked once a page. */
export const hasWebGPU = () =>
  (gpu ??= (async () => {
    if (!('gpu' in navigator)) return false
    const adapter = await navigator.gpu.requestAdapter().catch(() => null)
    return adapter !== null
  })())

/** The engine, once the page has loaded (`afterLoad`) and if `may` lets it draw — by default, if
 *  the browser has WebGPU; else nothing. */
export async function loadEngine(may: () => Promise<boolean> = hasWebGPU) {
  await afterLoad()
  if (!(await may())) return undefined
  return (await import(/* @vite-ignore */ ENGINE_URL)) as EngineModule
}

/** Whether the page wears the light theme, followed as the reader switches it. */
export function useBright() {
  // The page's theme from the first render: a later change would build its canvas twice.
  const [bright, setBright] = useState(
    () => typeof document !== 'undefined' && document.documentElement.dataset.theme === 'light',
  )
  useEffect(() => {
    const root = document.documentElement
    const read = () => setBright(root.dataset.theme === 'light')
    read()
    const watcher = new MutationObserver(read)
    watcher.observe(root, { attributes: true, attributeFilter: ['data-theme'] })
    return () => watcher.disconnect()
  }, [])
  return bright
}
