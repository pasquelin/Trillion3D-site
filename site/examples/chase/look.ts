/**
 * The look of the chase: everything the engine draws the city in, at its finest. The sky module —
 * the air, the light of the sky captured in real time, volumetric clouds and a height fog held as a
 * volume — under a low golden sun from the north-west, whose shadows reach every distance (the
 * virtual shadow maps), shade the clouds, the air and the fog, and whose clouds shadow the city.
 * Over the image, the passes of a film: the bloom, made while a film plays by a convolution with
 * the lens's own picture (`lensKernel.ts`), which throws a star and an anamorphic streak across the
 * sun; the motion blur; a depth of field pass that the cine cameras' lenses drive. The quality is
 * the engine's automatic one, the fog's and the cloud shadows' too; a few switches no preset turns
 * on are turned on here.
 */
import { DEG2RAD } from '#engine/packages/math/src/constants.ts'
import type { Engine, Families } from '../kit/engineTypes.ts'
import { lensKernel } from './lensKernel.ts'

/** The sun at the golden hour: 7° over the horizon, in the north-west (305° from north, east of it
 *  clockwise; north is −z, east +x), where most of the film's views look. */
const SUN = { elevation: 7, bearing: 305 }
/** How far the camera sees, metres: the city's HLOD to the horizon. */
export const FAR = 20000

type LookEngine = Families<'effect' | 'light'>
// The whole world: a family's setter takes options its getter's values do not, which a `Pick` of
// it would lose.
type LookWorld = Engine.World

/** The unit direction toward the sun. */
function sunDirection(): [number, number, number] {
  const up = SUN.elevation * DEG2RAD,
    way = SUN.bearing * DEG2RAD
  return [Math.sin(way) * Math.cos(up), Math.sin(up), -Math.cos(way) * Math.cos(up)]
}

/** The sky module: the air over a dark coast, the sky light captured live, a layer of broken
 *  clouds, and a thin height fog that pales the far city, lit as a volume so the sun's shafts
 *  show between the towers. */
const SKY = {
  atmosphere: { groundAlbedo: [0.07, 0.08, 0.09] },
  sun: false,
  skyLight: true,
  clouds: { baseAltitudeKm: 1.9, thicknessKm: 3, coverageBias: -0.3, wind: [1, 0.3, 0, 2] },
  heightFog: {
    baseDensity: 0.0022,
    falloff: 0.012,
    volumetric: true,
    screenSpaceScattering: true,
    skyLightScattering: { strength: 1 },
  },
}

/** The sun: the air's first sun, its shadow map read by the clouds, the air and the fog, and its
 *  clouds' shadow map cast over the city, 12 km round the camera. */
function placeSun(world: LookWorld, { light }: LookEngine) {
  const sun = light.directional({
    color: '#ffd29a',
    intensity: 10,
    castShadow: true,
    shadowsClouds: true,
    shadowsAir: true,
    atmosphereSunIndex: 0,
    castCloudShadows: true,
    cloudShadowExtentKm: 12,
  })
  sun.shadowsFog = true
  const [x, y, z] = sunDirection()
  sun.position.set(x * 1000, y * 1000, z * 1000)
  world.scene.add(sun)
  return sun
}

/** The film's passes: the world's own motion blur and bloom, and a depth of field pass, off until
 *  a cine camera hands it its lens. The bloom is handed the lens's own picture and made by a
 *  convolution with it while a film plays (`lensBloom`): a transform of the whole image every
 *  frame, a film's price and not a drive's — measured at some 8 ms of GPU a frame on a 4K canvas. */
function filmPasses(world: LookWorld, { effect }: LookEngine) {
  const { passes } = world.effects
  const bloom = passes.find((pass) => pass.kind === 'bloom') as Engine.Bloom | undefined,
    blur = passes.find((pass) => pass.kind === 'motionBlur') as Engine.MotionBlur | undefined
  if (!bloom || !blur) throw new Error('the world starts with its motion blur and its bloom')
  // The kernel first: a convolution without one is refused. It spans the image's width, which is
  // padded by half of it so the streak never wraps round. Only the sun's disc and its glints, over
  // 50 in exposed light, are boosted before the transform: they throw the star and the streak; a
  // lit wall barely spreads.
  const depthOfField = effect.depthOfField()
  world.effects.add(depthOfField)
  bloom.convolution = {
    kernel: lensKernel(),
    size: 1,
    bufferScale: 0.5,
    preFilterMin: 50,
    preFilterMult: 4,
    preFilterMax: 90000,
  }
  const own = { method: bloom.method, intensity: bloom.intensity }
  /** The bloom made by the lens's convolution (`on`), or the world's own again. */
  const lensBloom = (on: boolean) =>
    void Object.assign(bloom, on ? { method: 'convolution' as const, intensity: 1 } : own)
  return { blur, depthOfField, lensBloom }
}

/** Dresses `world` for the chase: its sky, its sun, its film passes and the switches no quality
 *  preset turns on. */
export function cinematicLook(world: LookWorld, engine: LookEngine) {
  world.camera.near = 0.1
  world.camera.far = FAR
  world.scene.sky = SKY
  // The ground, the city's far field, primes the depth pyramid of a first image or a cut, so the
  // hills hide what lies behind them from that image on; a moving car leaves no streak in the
  // indirect light of the road it crossed; the meshes the page makes — the car, the signals —
  // have their distance fields built on this device, for the shadows and the light they bounce.
  world.hiz = { hizPrime: 'whenMissing' }
  world.indirectLight = { screenProbeRejectBasedOnNormal: true }
  world.globalDistanceField = { runtimeMeshDistanceFields: true }
  return { sun: placeSun(world, engine), ...filmPasses(world, engine) }
}

/** What `cinematicLook` sets up, which the cameras and the films drive. */
export type CityLook = ReturnType<typeof cinematicLook>
