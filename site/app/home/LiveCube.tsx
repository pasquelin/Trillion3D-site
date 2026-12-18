import { useEffect, useRef, useState } from 'react'
import { PALETTES } from './backdropScene.ts'
import type { EngineModule } from './backdropScene.ts'
import { loadEngine, useBright } from './enginePage.ts'
import { Picture } from './HomeParts.tsx'

/** The page the start's code draws, as a picture: what a reader sees before the engine starts and
 *  without WebGPU. */
const STILL = 'a-first-world'

/**
 * The start's code, running: the very scene its ten lines build — a world with orbit controls, a
 * blue cube, the sun and an ambient light, the camera at (2, 2, 3) —, drawn by the engine once the
 * page has loaded and the frame has come near the screen. Its picture stands in until then, and
 * for good without WebGPU. Its controls wait for a press on it, so the wheel scrolls the page past
 * it. The world rests when nothing moves and is freed on leaving.
 */
export function LiveCube({ label, className = '' }: { label: string; className?: string }) {
  const canvas = useRef<HTMLCanvasElement | null>(null)
  const bright = useBright()
  const [drawn, setDrawn] = useState(false)
  useEffect(() => {
    const host = canvas.current
    if (!host) return
    let disposed = false
    // The listeners that hand the controls over, gone with the world.
    const taking = new AbortController()
    let world: ReturnType<EngineModule['createWorld']> | undefined
    const start = async () => {
      const engine = await loadEngine()
      if (disposed || !engine) return
      const { createWorld, geometry, light, material, math, object } = engine
      world = createWorld(host, {
        controls: 'orbit',
        loadingIndicator: false,
        pixelRatio: Math.min(window.devicePixelRatio, 2),
      })
      world.scene.background = math.color(PALETTES[bright ? 'light' : 'dark'].sky)
      const paint = material.meshStandard({ color: '#3d8bd9' })
      const cube = object.mesh(geometry.box(1, 1, 1), paint)
      const sun = light.directional({ intensity: 3, position: [5, 10, 2] })
      world.scene.add(cube)
      world.scene.add(sun)
      world.scene.add(light.ambient({ intensity: 0.4 }))
      world.camera.position.set(2, 2, 3)
      world.camera.lookAt(0, 0, 0)
      // The orbit takes every wheel turn over the canvas: off until the reader takes the cube, a
      // page scrolled past it keeps scrolling. The press that takes it turns it already: heard
      // before the controls' own listener, in the capture phase.
      const controls = world.controls
      controls.enabled = false
      const take = () => void (controls.enabled = true)
      const { signal } = taking
      host.addEventListener('pointerdown', take, { capture: true, once: true, signal })
      host.addEventListener('focus', take, { once: true, signal })
      setDrawn(true)
    }
    // Started as the frame comes within a screen of the view, not before.
    const watcher = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        watcher.disconnect()
        start().catch((error: unknown) => console.warn('The live cube could not start:', error))
      },
      { root: document.getElementById('main-content'), rootMargin: '600px 0px' },
    )
    watcher.observe(host)
    return () => {
      disposed = true
      taking.abort()
      watcher.disconnect()
      world?.dispose()
      setDrawn(false)
    }
  }, [bright])
  return (
    <figure
      className={`relative min-h-72 overflow-hidden rounded-box bg-(--hero) ring-1 ring-base-300 ${className}`}
    >
      <Picture
        id={STILL}
        alt=""
        sizes="(min-width: 1024px) 40vw, 100vw"
        className={`absolute inset-0 h-full transition-opacity duration-700 ${drawn ? 'opacity-0' : 'opacity-100'}`}
      />
      {/* A new canvas for each theme: the world is built again under the theme's sky. */}
      <canvas
        key={String(bright)}
        ref={canvas}
        role="img"
        aria-label={label}
        className="absolute inset-0 h-full w-full touch-none"
      />
      <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 bg-linear-to-t from-(--caption)/85 to-transparent px-4 pt-8 pb-3 text-sm font-semibold text-(--caption-ink)">
        {label}
      </figcaption>
    </figure>
  )
}
