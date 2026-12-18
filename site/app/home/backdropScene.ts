import type * as Engine from '#engine/packages/sdk-browser/src/index.ts'

/** The engine as the site serves it to every example (`runtime/engine.js`). */
export type EngineModule = typeof Engine

/** Where the site serves the engine: fetched by the home's backdrop alone, never bundled. */
export const ENGINE_URL = '/runtime/engine.js'

/** The backdrop's colours in each theme: the sky, the floor, the towers, the light from above and
 *  below, and the lamps' — on the dark stage the site's green, cyan, violet and coral; in the light
 *  theme pale stone under a pale sky, lamps of the accent's blues. The sky is the hero's colour,
 *  also the live cube's (`LiveCube`). */
export const PALETTES = {
  dark: {
    sky: '#0e1621',
    floor: '#1b2230',
    stone: '#62759c',
    above: '#6f7fa8',
    below: '#141a24',
    shine: 1.1,
    lamps: ['#9be38a', '#5fd3e6', '#c08cf0', '#ff9a6b'],
  },
  light: {
    sky: '#eaf0f8',
    floor: '#cdd8e8',
    stone: '#6d84ab',
    above: '#ffffff',
    below: '#5d6f8e',
    shine: 1.3,
    lamps: ['#2c4170', '#3b6fd6', '#5fa8d3', '#7c93c3'],
  },
}
/** How many lamps circle the towers, each a point light and its glowing bulb. */
const LAMPS = 24
/** The towers per side of the square they stand in. */
const SIDE = 9
/** The towers' spacing, in metres. */
const STEP = 1.6

/** The camera's distance from the city's centre, in metres. */
const ORBIT = 17
/** How far beside the city a wide hero's camera looks, in metres. */
const ASIDE = 5

/** A height between `low` and `high` that each tower keeps: no random draw, the same city each
 *  time. */
const heightOf = (row: number, column: number, low: number, high: number) =>
  low + (((row * 7 + column * 13 + 97) % 11) / 10) * (high - low)

/**
 * The home's backdrop, drawn by the engine: a small city of towers on a polished floor, in the
 * colours of the theme (`light` or not), lamps circling between them, a camera turning slowly round it all. The page
 * leads the loop (`interactive: false`): `draw` moves the lamps and the camera to `seconds` and
 * draws one frame; nothing is drawn between two calls.
 */
export function backdropOf(engine: EngineModule, canvas: HTMLCanvasElement, bright: boolean) {
  const { createWorld, effect, geometry, light, material, math, object } = engine
  const palette = PALETTES[bright ? 'light' : 'dark']
  const world = createWorld(canvas, {
    interactive: false,
    loadingIndicator: false,
    pixelRatio: Math.min(window.devicePixelRatio, 1.5),
  })
  world.exposure = 1
  world.scene.background = math.color(palette.sky)

  const floor = object.mesh(
    geometry.box(SIDE * STEP + 8, 0.2, SIDE * STEP + 8),
    material.meshStandard({ color: palette.floor, roughness: 0.2, metalness: 0.4 }),
  )
  floor.position.y = -0.1
  world.scene.add(floor)

  const tower = geometry.box(0.7, 1, 0.7)
  const stone = material.meshStandard({ color: palette.stone, roughness: 0.35, metalness: 0.3 })
  const middle = (SIDE - 1) / 2
  for (let row = 0; row < SIDE; row++)
    for (let column = 0; column < SIDE; column++) {
      // The centre rises highest, a skyline seen from any side.
      const distance = Math.max(Math.abs(row - middle), Math.abs(column - middle)) / middle
      const height = heightOf(row, column, 0.4, 3.6 - distance * 2.2)
      const mesh = object.mesh(tower, stone)
      mesh.scale.y = height
      mesh.position.set((column - middle) * STEP, height / 2, (row - middle) * STEP)
      world.scene.add(mesh)
    }
  world.scene.add(
    light.hemisphere({
      intensity: palette.shine,
      color: palette.above,
      groundColor: palette.below,
    }),
  )

  const bulb = geometry.sphere(0.09, 16, 12)
  const lamps = Array.from({ length: LAMPS }, (_, index) => {
    const colour = math.color(palette.lamps[index % palette.lamps.length])
    const glow = light.point({
      color: colour,
      intensity: 30,
      intensityUnits: 'candelas',
      distance: 7,
      radius: 0.09,
      castShadow: false,
    })
    const mesh = object.mesh(
      bulb,
      material.meshStandard({ color: '#000000', emissive: colour, emissiveIntensity: 12 }),
    )
    mesh.castShadow = false
    world.scene.add(glow, mesh)
    return { glow, mesh, phase: index * 2.39996, orbit: 2 + (index % 6) * 1.2 }
  })
  world.effects.add(effect.bloom({ intensity: 0.25 }))

  return {
    draw(seconds: number) {
      for (const { glow, mesh, phase, orbit } of lamps) {
        const angle = phase + seconds * (0.5 / orbit)
        const y = 2.6 + Math.sin(seconds * 0.8 + phase) * 0.9
        glow.position.set(Math.cos(angle) * orbit, y, Math.sin(angle) * orbit)
        mesh.position.copy(glow.position)
      }
      // On a wide hero the camera looks beside the city, which then stands at the start of the line
      // (left, or right in a right-to-left page), behind the words and their veil, where the demo
      // at the end does not hide it.
      const turn = seconds * 0.06
      const wide = canvas.clientWidth > canvas.clientHeight * 1.4
      const aside = wide ? (document.documentElement.dir === 'rtl' ? ASIDE : -ASIDE) : 0
      world.camera.position.set(Math.cos(turn) * ORBIT, 7.5, Math.sin(turn) * ORBIT)
      world.camera.lookAt(-Math.sin(turn) * aside, 1, Math.cos(turn) * aside)
      world.render()
    },
    dispose: () => world.dispose(),
  }
}
