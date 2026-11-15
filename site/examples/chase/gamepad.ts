/**
 * A gamepad in the Gamepad API's standard layout, read once a frame (`navigator.getGamepads`): its
 * right trigger the accelerator and its left one the brake, both analog, its left stick the wheel
 * past a dead zone, A the handbrake; Y changes the camera, View starts again and Menu pauses.
 * What it reads is handed to the car's vehicle as its pedals and wheel (`VehicleInput`), the keys'
 * own way to it; a press is told once, on the frame it starts.
 */

/** A button of the standard layout, by its index. */
export const PAD = { handbrake: 0, camera: 3, brake: 6, throttle: 7, restart: 8, pause: 9 } as const

/** The share of the stick's travel that reads nothing: a worn stick never steers alone. */
const DEAD_ZONE = 0.12
/** The stick's response past the dead zone: above 1, the first half of the travel is gentle. */
const RESPONSE = 1.5

/** What the page reads of a gamepad. */
export interface PadLike {
  readonly axes: readonly number[]
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[]
  readonly connected?: boolean
  readonly mapping?: string
}

/** The pedals and the wheel, as a vehicle hears them. */
export interface Pedals {
  throttle: number
  brake: number
  steer: number
  handbrake: boolean
}

/** The first connected gamepad of the standard layout, else the first connected one. */
export function firstPad(pads: readonly (PadLike | null)[]): PadLike | null {
  const connected = pads.filter((pad): pad is PadLike => !!pad && pad.connected !== false)
  return connected.find(({ mapping }) => mapping === 'standard') ?? connected[0] ?? null
}

/** A stick's axis past the dead zone, spread again over the rest of its travel and shaped. */
const shaped = (value: number) => {
  const travel = Math.min(1, Math.abs(value))
  return travel <= DEAD_ZONE
    ? 0
    : Math.sign(value) * ((travel - DEAD_ZONE) / (1 - DEAD_ZONE)) ** RESPONSE
}

/** The pedals and the wheel `pad` holds now. */
export function padPedals({ axes, buttons }: PadLike): Pedals {
  return {
    throttle: buttons[PAD.throttle]?.value ?? 0,
    brake: buttons[PAD.brake]?.value ?? 0,
    steer: shaped(axes[0] ?? 0),
    handbrake: buttons[PAD.handbrake]?.pressed ?? false,
  }
}

/** Whether two readings drive the same. */
export const samePedals = (a: Pedals, b: Pedals) =>
  a.throttle === b.throttle &&
  a.brake === b.brake &&
  a.steer === b.steer &&
  a.handbrake === b.handbrake

/** The buttons of `pad` pressed since `held` was last written, which it is now. */
export function padPresses(pad: PadLike, held: boolean[]): number[] {
  const pressed: number[] = []
  pad.buttons.forEach(({ pressed: down }, index) => {
    if (down && !held[index]) pressed.push(index)
    held[index] = down
  })
  return pressed
}
