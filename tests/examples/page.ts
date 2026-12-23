/**
 * An example page run in Node as a browser runs it, on the engine's mock GPU device: its module
 * script, its runtime modules (`../runtime/engine.js` the site's engine module, `../runtime/kit.js`
 * the site's kit, `../runtime/chase.js` the car chase's game, `../runtime/groom.js` the hair
 * examples' groom, all from their sources), its own
 * cooked assets read from disk at the addresses it asks, its workers on threads, its frames run by
 * the test. Nothing is drawn and no browser runs: the mock device records every command and runs
 * none of the GPU's work but the kernels it has a CPU double of, so a proof reads the scene, the
 * physics, the sound, the panel and the readouts — what the page does —, never pixels.
 *
 * The page document is the engine bench's (`bench/dawn/page/dom.ts`); the device is the engine
 * tests' (`tests/kit/fakeDevice`), handed out by a WebGPU adapter of a laptop's limits.
 */
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { setTimeout as sleep } from 'node:timers/promises'
import { installBrowser } from '#engine/bench/dawn/page/dom.ts'
import { readPage } from '#engine/bench/dawn/page/page.ts'
import { settleWorkers } from '#engine/bench/kit/worker.ts'
import { fakeDevice } from '#engine/tests/kit/fakeDevice/fakeDevice.ts'
import {
  FakeContext,
  PageBuffer,
} from '#engine/packages/sdk-browser/src/modules/audio/fakeAudio.fixture.ts'
import { length3 } from '#engine/packages/math/src/vector/vector.ts'
import type { ParticleEmitterSpec } from '#engine/packages/sdk-core/src/modules/particles/emitter.ts'
import { ROOT } from '../../scripts/engine.ts'
import { pageWorlds, type PageWorld } from '../../site/examples/kit/pageWorld.ts'

/** The limits a laptop's Chrome grants, the buffers capped so that a pool the engine sizes by them
 *  stays small in the test's memory: 256 MiB, and a storage buffer binds as much as a buffer
 *  holds — the crowd of ragdolls' deformed characters bind more than 128 MiB of one. */
const LIMITS: Record<string, number> = {
  maxTextureDimension1D: 16384,
  maxTextureDimension2D: 16384,
  maxTextureDimension3D: 2048,
  maxTextureArrayLayers: 2048,
  maxBindGroups: 4,
  maxBindGroupsPlusVertexBuffers: 24,
  maxBindingsPerBindGroup: 1000,
  maxDynamicUniformBuffersPerPipelineLayout: 10,
  maxDynamicStorageBuffersPerPipelineLayout: 8,
  maxSampledTexturesPerShaderStage: 48,
  maxSamplersPerShaderStage: 16,
  maxStorageBuffersPerShaderStage: 10,
  maxStorageBuffersInVertexStage: 10,
  maxStorageBuffersInFragmentStage: 10,
  maxStorageTexturesPerShaderStage: 8,
  maxStorageTexturesInVertexStage: 8,
  maxStorageTexturesInFragmentStage: 8,
  maxUniformBuffersPerShaderStage: 12,
  maxUniformBufferBindingSize: 65536,
  maxStorageBufferBindingSize: 256 << 20,
  minUniformBufferOffsetAlignment: 256,
  minStorageBufferOffsetAlignment: 256,
  maxVertexBuffers: 8,
  maxBufferSize: 256 << 20,
  maxVertexAttributes: 16,
  maxVertexBufferArrayStride: 2048,
  maxInterStageShaderVariables: 16,
  maxColorAttachments: 8,
  maxColorAttachmentBytesPerSample: 64,
  maxComputeWorkgroupStorageSize: 32768,
  maxComputeInvocationsPerWorkgroup: 1024,
  maxComputeWorkgroupSizeX: 1024,
  maxComputeWorkgroupSizeY: 1024,
  maxComputeWorkgroupSizeZ: 64,
  maxComputeWorkgroupsPerDimension: 65535,
}

/** The display an example is run for: a small window, one pixel a point. */
const DISPLAY = { width: 640, height: 360, ratio: 1 }

/** The WebGPU of the page: one adapter of `LIMITS`, its device the engine tests' mock. */
function installMockGpu() {
  const gpu = fakeDevice({ limits: LIMITS, asyncPipelines: false })
  const adapter = {
    features: new Set<string>(),
    limits: LIMITS,
    info: { vendor: 'mock', architecture: 'mock', device: '', description: 'mock device' },
    isFallbackAdapter: false,
    requestDevice: async () => gpu.device,
  }
  const navigator = {
    ...Object.fromEntries(Object.entries(Object.getOwnPropertyDescriptors(globalThis.navigator))),
    userAgent: 'Mozilla/5.0 (Macintosh) Chrome/142 Safari/537.36',
    language: 'en',
    languages: ['en'],
    hardwareConcurrency: 8,
    gpu: {
      requestAdapter: async () => adapter,
      getPreferredCanvasFormat: () => 'bgra8unorm',
      wgslLanguageFeatures: new Set(['readonly_and_readwrite_storage_textures']),
    },
  }
  Object.defineProperty(globalThis, 'navigator', { value: navigator, configurable: true })
  return gpu
}

/** The pictures a page paints itself: `ImageData`, and `createImageBitmap` taking one as it is —
 *  its size and its pixels, all the mock device copies. Every other source goes to the bench's. */
function installPaintedPictures() {
  class ImageData {
    readonly data: Uint8ClampedArray
    readonly width: number
    readonly height: number
    constructor(data: Uint8ClampedArray, width: number, height = data.length / 4 / width) {
      this.data = data
      this.width = width
      this.height = height
    }
  }
  const decode = globalThis.createImageBitmap
  Object.assign(globalThis, {
    ImageData,
    createImageBitmap: async (source: unknown, options?: ImageBitmapOptions) =>
      source instanceof ImageData
        ? { width: source.width, height: source.height, close() {} }
        : decode(source as ImageBitmapSource, options),
  })
}

/** The page's Web Audio: the engine tests' context, which plays nothing and keeps every node, its
 *  clock moved by the page's frames (`contexts`); and the samples a page makes itself, as the
 *  browser's `new AudioBuffer({ numberOfChannels, length, sampleRate })` makes them. */
function installMockAudio() {
  const contexts: FakeContext[] = []
  class PageContext extends FakeContext {
    readonly created: Record<string, number> = {}
    constructor() {
      super()
      contexts.push(this)
      for (const make of ['createConvolver', 'createPanner', 'createBiquadFilter'] as const) {
        const made = this[make].bind(this) as () => unknown
        this[make] = (() => ((this.created[make] = (this.created[make] ?? 0) + 1), made())) as never
      }
    }
  }
  Object.assign(globalThis, { AudioContext: PageContext, AudioBuffer: PageBuffer })
  return contexts as (FakeContext & { created: Record<string, number> })[]
}

/** The quality a laptop's benchmark gives. */
const PRESET = 'balanced'

/** Where the engine module keeps the particle emitters the page makes (`ExamplePage.emitters`). */
const EMITTERS = 'exampleEmitters'

/** The page's engine module: the site's (`site/examples/engine.ts`), its worlds made at a fixed
 *  quality preset, as a browser that ran the hardware benchmark on an earlier visit opens them — the
 *  benchmark times the GPU, which the mock device has not —, each particle emitter they make kept
 *  with the calls it is asked (`EMITTERS`): the mock device runs none of the particles' work. */
function engineModule() {
  const site = pathToFileURL(resolve(ROOT, 'site/examples/engine.ts')).href
  const code = `export * from '${site}';
import { createWorld as siteWorld } from '${site}';
export function createWorld(target, options = {}, ...rest) {
  const world = siteWorld(target, { ...options, quality: { preset: '${PRESET}', ...options.quality } }, ...rest);
  const add = world.particles.add.bind(world.particles);
  world.particles.add = (spec) => {
    const handle = add(spec), made = { spec, handle, calls: [] };
    for (const name of ['burst', 'update', 'restart', 'advance']) {
      const call = handle[name];
      handle[name] = (argument) => (made.calls.push([name, argument]), call(argument));
    }
    (globalThis.${EMITTERS} ??= []).push(made);
    return handle;
  };
  return world;
}`
  return `data:text/javascript,${encodeURIComponent(code).replaceAll("'", '%27')}`
}

/** A particle emitter the page made: what it asked, its handle, and every call it took since —
 *  `burst`, `update`, `restart`, `advance` — with its argument. */
export interface MadeEmitter {
  spec: ParticleEmitterSpec
  handle: { readonly alive: number }
  calls: [name: string, argument: unknown][]
}

/** The counts `emitter` was asked to burst, in order. */
export const burstsOf = (emitter: MadeEmitter) =>
  emitter.calls.flatMap(([name, count]) => (name === 'burst' ? [count as number] : []))

/** A running example: its worlds, its document, its frames. */
export interface ExamplePage {
  /** The worlds the page made, in order. */
  readonly worlds: readonly PageWorld[]
  /** The particle emitters its worlds made, in order. */
  readonly emitters: readonly MadeEmitter[]
  /** Runs `count` frames of `step` ms each, the page's workers answering between them. Resolves to
   *  each frame's main-thread time, ms. */
  frames(count: number, step?: number): Promise<number[]>
  /** Runs frames until `done()` holds, at most `most`; throws past them, naming `what`. Resolves
   *  to the frames it ran. */
  until(done: () => boolean, what: string, most?: number): Promise<number>
  /** The page's audio contexts (the engine makes one): every source they made, every node they
   *  connected, and how many convolvers, panners and filters (`created`). */
  readonly audio: readonly (FakeContext & { created: Record<string, number> })[]
  /** The mock device the page's worlds draw with, and what it recorded. */
  readonly gpu: ReturnType<typeof fakeDevice>
  /** The canvas the page draws on. */
  readonly canvas: HTMLCanvasElement
  /** Dispatches a pointer press and release at the canvas point (`x`, `y`), in CSS pixels. */
  click(x: number, y: number): void
  /** Dispatches one pointer event of `type` (`pointerdown`, `pointermove`, `pointerup`, `click`) at
   *  the canvas point (`x`, `y`), in CSS pixels, the main button held from the press to the release. */
  pointer(type: string, x: number, y: number): void
  /** The panel's control labelled `label` set to `value`, as the reader's input and release. */
  set(label: string, value: number | boolean | string): void
  /** The panel's button labelled `label` pressed. */
  press(label: string): void
  /** The text of the readout labelled `label`. */
  readout(label: string): string
  /** What the banner shows: its heading, the example's title, and its line. */
  banner(): { title: string; line: string }
  /** Every error the page threw or the console printed. */
  readonly errors: string[]
  /** The page left: its worlds disposed, their workers and sessions let go, its module removed. */
  close(): void
}

/** Every element of `selector` in the page: its document's and its shadow roots' — the kit's panel
 *  and readouts lie in one (`kit/overlay.ts`). */
const everywhere = (document: Document, roots: readonly ParentNode[], selector: string) =>
  [document, ...roots].flatMap((root) => [...root.querySelectorAll(selector)])

/** The shadow roots the page attaches, kept: the mock document keeps none. */
function keepShadowRoots(document: Document) {
  const roots: ParentNode[] = []
  const prototype = Object.getPrototypeOf(document.createElement('div')) as {
    attachShadow(init: ShadowRootInit): ParentNode
  }
  const attach = prototype.attachShadow
  prototype.attachShadow = function (init) {
    const root = attach.call(this, init)
    roots.push(root)
    return root
  }
  return roots
}

/** How a page is run: `crossOriginIsolated`, its document isolated as the site serves its pages
 *  (`scripts/docs/serve.ts`, checked by the deploy) — what the compiler run in the page asks, its
 *  threads sharing one memory. Left out, a document that is not, as the other pages are proved. */
interface ExampleOptions {
  crossOriginIsolated?: boolean
}

/** The milliseconds of one of the page's frames: sixty a second. */
export const FRAME_MS = 1000 / 60

/**
 * Runs `site/examples/<name>.html` on the mock device until its script has run through (its top
 * level awaited, its frames run meanwhile), then hands it to the test.
 */
export async function runExample(
  name: string,
  { crossOriginIsolated = false }: ExampleOptions = {},
): Promise<ExamplePage> {
  if (crossOriginIsolated)
    Object.defineProperty(globalThis, 'crossOriginIsolated', { value: true, configurable: true })
  const file = resolve(ROOT, 'site', 'examples', `${name}.html`)
  const page = readPage(file)
  const browser = installBrowser(DISPLAY, pathToFileURL(file).href, page.canvasIds, page.elementIds)
  // The kit reads its words beside the runtime it is built into (`runtime/kit.js` reads
  // `examples/i18n/`); run from its sources, that folder is the pages' own.
  const fetchFile = globalThis.fetch
  globalThis.fetch = (input, init) =>
    fetchFile(String(input).replace('/site/examples/examples/i18n/', '/site/examples/i18n/'), init)
  const gpu = installMockGpu()
  const audio = installMockAudio()
  installPaintedPictures()
  const roots = keepShadowRoots(globalThis.document)
  const errors: string[] = []
  const heard = (...args: unknown[]) => errors.push(args.map(String).join(' '))
  console.error = heard
  process.on('unhandledRejection', (reason) => heard('unhandled', reason))
  const modules: Record<string, string> = {
    '../runtime/engine.js': engineModule(),
    '../runtime/kit.js': pathToFileURL(resolve(ROOT, 'site/examples/kit/index.ts')).href,
    '../runtime/chase.js': pathToFileURL(resolve(ROOT, 'site/examples/chase/index.ts')).href,
    '../runtime/groom.js': pathToFileURL(resolve(ROOT, 'site/examples/groom/index.ts')).href,
  }
  let code = page.scripts.join('\n;\n')
  for (const [from, to] of Object.entries(modules))
    code = code.replaceAll(`'${from}'`, `'${to}'`).replaceAll(`"${from}"`, `'${to}'`)
  let now = 0
  const frame = async (step: number) => {
    now += step
    for (const context of audio) context.currentTime = now / 1000
    const started = performance.now()
    browser.frame(now)
    const spent = performance.now() - started
    // Every answer of the workers in before the next frame, as a browser at its pace has them: the
    // physics steps the frame asked, whatever this machine's load.
    await settleWorkers(5000)
    await sleep(0)
    return spent
  }
  // The page's top level awaits its loads, some of which wait for a frame: frames run meanwhile.
  let ran = false
  // Written beside nothing of the site's, as its own module: a stack names its lines.
  const folder = mkdtempSync(join(tmpdir(), 'trillion3d-example-')),
    module = resolve(folder, `${name}.mjs`)
  writeFileSync(module, code)
  // The page leaves: its worlds are disposed (a worker's port would keep the test's process alive)
  // and its module removed. A page that fails to start leaves too, before its error is thrown.
  const leave = () => {
    if (crossOriginIsolated) Reflect.deleteProperty(globalThis, 'crossOriginIsolated')
    for (const world of [...pageWorlds()]) (world as unknown as { dispose(): void }).dispose()
    rmSync(folder, { recursive: true, force: true })
  }
  try {
    const running = import(pathToFileURL(module).href).finally(() => (ran = true))
    for (let spins = 0; !ran; spins++) {
      if (spins > 20_000) throw new Error(`${name}: its script never ran through`)
      await frame(FRAME_MS)
    }
    await running
    // The first image: the session opens on the scene the script built, its programs made.
    let drawn = false
    const heardFrames = (
      pageWorlds()[0] as unknown as { onFrame(hook: () => void): () => void }
    ).onFrame(() => (drawn = true))
    for (let spins = 0; !drawn; spins++) {
      if (spins > 2000) throw new Error(`${name}: its world never drew`)
      await frame(FRAME_MS)
    }
    heardFrames()
  } catch (error) {
    leave()
    throw error
  }
  const document = globalThis.document
  const canvas = document.getElementById(page.canvasIds[0]) as HTMLCanvasElement
  const pointer = (type: string, x: number, y: number) => {
    const at = { clientX: x, clientY: y, offsetX: x, offsetY: y, pointerId: 1, isPrimary: true }
    canvas.dispatchEvent(
      new browser.InputEvent(type, {
        ...at,
        buttons: type === 'pointerdown' || type === 'pointermove' ? 1 : 0,
      }),
    )
  }
  return {
    get worlds() {
      return pageWorlds()
    },
    get emitters() {
      return (globalThis as unknown as Record<string, MadeEmitter[] | undefined>)[EMITTERS] ?? []
    },
    canvas,
    gpu,
    audio,
    errors,
    async frames(count, step = FRAME_MS) {
      const times: number[] = []
      for (let k = 0; k < count; k++) times.push(await frame(step))
      return times
    },
    async until(done, what, most = 1200) {
      let count = 0
      for (; !done(); count++) {
        if (count >= most) throw new Error(`${name}: ${what} not within ${most} frames`)
        await frame(FRAME_MS)
      }
      return count
    },
    pointer,
    click(x, y) {
      for (const type of ['pointerdown', 'pointerup', 'click']) pointer(type, x, y)
    },
    set(label, value) {
      const row = everywhere(document, roots, 'label').find(
        (each) => each.querySelector('span')?.textContent === label,
      )
      if (!row) throw new Error(`no control labelled ${label}`)
      const input = row.querySelector('input, select') as HTMLInputElement
      if (typeof value === 'boolean') input.checked = value
      else input.value = String(value)
      if (input.type === 'range')
        Object.defineProperty(input, 'valueAsNumber', { value: Number(value), configurable: true })
      ;(input.onchange as (() => void) | null)?.()
    },
    press(label) {
      for (const button of everywhere(document, roots, 'button') as HTMLButtonElement[])
        if (button.textContent === label) return void (button.onclick as () => void)()
      throw new Error(`no button labelled ${label}`)
    },
    close: leave,
    banner() {
      const heading = everywhere(document, roots, 'strong')[0] as HTMLElement | undefined
      if (!heading) throw new Error('no banner')
      const title = heading.hidden ? '' : (heading.textContent ?? '')
      const words = heading.parentElement?.lastElementChild
      return { title, line: words?.textContent ?? '' }
    },
    readout(label) {
      for (const row of everywhere(document, roots, 'p'))
        if (row.querySelector('span')?.textContent === label)
          return row.querySelector('output')?.textContent ?? ''
      throw new Error(`no readout labelled ${label}`)
    },
  }
}

/** A node of the page's first world, as the scene names it. */
export type SceneNode = {
  name: string
  parent: SceneNode | null
  position: { x: number; y: number; z: number }
  rotation: { x: number; y: number; z: number }
  visible: boolean
  /** Its body in the world's physics, a new one each time it is set (`Mesh.physics`). */
  physics?: object | null
}

/** The node named `name` in the page's first world; throws for none. */
export function sceneNode(page: ExamplePage, name: string): SceneNode {
  const { scene } = page.worlds[0] as unknown as {
    scene: { getObjectByName(name: string): SceneNode | undefined }
  }
  const found = scene.getObjectByName(name)
  if (!found) throw new Error(`no node named ${name}`)
  return found
}

/** The median of `values`. */
export function median(values: readonly number[]) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.floor(sorted.length / 2)]
}

type Xyz = { x: number; y: number; z: number }

/** The canvas point, in CSS pixels, whose ray from the page's first world's camera passes nearest
 *  `point`: a grid of the canvas searched, then each finer grid about the best. */
export function aimAt(page: ExamplePage, point: Xyz): { x: number; y: number } {
  const { camera } = page.worlds[0] as unknown as {
    camera: { rayThrough(x: number, y: number, aspect: number): { origin: Xyz; direction: Xyz } }
  }
  const { clientWidth: width, clientHeight: height } = page.canvas
  const miss = (x: number, y: number) => {
    const { origin, direction } = camera.rayThrough(
      (x / width) * 2 - 1,
      1 - (y / height) * 2,
      page.canvas.width / page.canvas.height,
    )
    const to = { x: point.x - origin.x, y: point.y - origin.y, z: point.z - origin.z }
    const along = to.x * direction.x + to.y * direction.y + to.z * direction.z
    return length3(
      to.x - along * direction.x,
      to.y - along * direction.y,
      to.z - along * direction.z,
    )
  }
  let best = { x: width / 2, y: height / 2 },
    span = width / 2
  for (let round = 0; round < 6; round++, span /= 4) {
    const centre = best
    for (let i = -8; i <= 8; i++)
      for (let j = -8; j <= 8; j++) {
        const x = centre.x + (i * span) / 8,
          y = centre.y + (j * span) / 8
        if (x >= 0 && y >= 0 && x <= width && y <= height && miss(x, y) < miss(best.x, best.y))
          best = { x, y }
      }
  }
  return best
}
