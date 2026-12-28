import { GOLDEN_ANGLE, RAD2DEG } from '#engine/packages/math/src/constants.ts'
import { ceilDiv } from '#engine/packages/math/src/scalar/integers.ts'
import { plainLength3 } from '#engine/packages/math/src/vector/vector.ts'
import { sineHash } from '../kit/random.ts'
import {
  bust,
  ellipsoid,
  fromSkull,
  gradient,
  HEAD,
  hairline,
  scaled,
  SKULL,
  smooth,
  type Distance,
  type Six,
  type Triple,
} from './bust.ts'

// THE GROOM, grown here: roots spread evenly over the scalp above a hairline, each strand
// combed away from a side parting, then stepped a centimetre at a time under gravity and kept
// off the bust (and off the face) by the distance. Each one is a strand, or the spine of a card.
const FACE: Six = [0, scaled(0.44), 0.075 * HEAD, 0.07 * HEAD, 0.11 * HEAD, 0.065 * HEAD]
const keptOff: Distance = (x, y, z) => Math.min(bust(x, y, z), ellipsoid(x, y, z, ...FACE))
const PART = 0.022
/** The metres a strand grows by at each step. */
const STEP = 0.0125
const GRAVITY = 16
/** A strand grown: its points from the root, and the way out of the hair at each. */
export interface Grown {
  spine: Triple[]
  out: Triple[]
}
export function grow(root: Triple, normal: Triple, length: number, offset: number): Grown {
  const [x, , z] = root
  const up = normal[1],
    front = Math.max(0, normal[2]),
    away = x > PART ? 1 : -1
  // The comb: away from the parting on the crown and off the forehead, back from the crown's
  // whorl, down everywhere else.
  const top = smooth(0.3, 0.85, up),
    brow = smooth(0.15, 0.5, front),
    crown = smooth(-0.05, -0.4, normal[2]) * top
  let fx = away * (0.15 + 0.85 * top + brow) * (1 - 0.7 * crown),
    fy = top - 1 - 0.2 * brow,
    fz = -0.2 - 0.7 * brow - crown
  const along = fx * normal[0] + fy * normal[1] + fz * normal[2]
  fx -= normal[0] * along
  fy -= normal[1] * along
  fz -= normal[2] * along
  let l = plainLength3(fx, fy, fz)
  let dx = fx / l + normal[0] * 0.04,
    dy = fy / l + normal[1] * 0.04,
    dz = fz / l + normal[2] * 0.04
  // Below the jaw the hair falls behind the shoulders, but a lock from the front of the
  // heavy side, which sweeps forward over its shoulder: the sweep turns a strand so far and
  // no further.
  const sweep = away < 0 && z > 0 ? 5 : -7
  const spine: Triple[] = [[...root]],
    out: Triple[] = [[...normal]],
    n: Triple = [0, 0, 0]
  let [px, py, pz] = root,
    free = false
  const steps = ceilDiv(length, STEP)
  for (let s = 1; s <= steps; s++) {
    // Gravity, twice as strong on a strand that hangs free below the head: off a shoulder it
    // falls, rather than standing out in the air.
    dy -= GRAVITY * STEP * (free && py < 0.4 ? 2 : 1)
    if (sweep < 0 ? pz > -0.1 && dz > -0.5 : pz < 0.08 && dz < 0.5)
      dz += sweep * STEP * smooth(0.5, 0.42, py)
    l = plainLength3(dx, dy, dz)
    let qx = px + (dx / l) * STEP,
      qy = py + (dy / l) * STEP,
      qz = pz + (dz / l) * STEP
    const d = keptOff(qx, qy, qz)
    gradient(keptOff, qx, qy, qz, n, d)
    // Kept off the bust by the layer's offset; held to the head while the head's surface
    // faces up or out, as combed hair is, and let fall where it turns under.
    const hold =
      d < offset
        ? offset - d
        : d < offset + 0.03 && s * STEP < 0.25
          ? 0.6 * (offset - d) * smooth(-0.45, 0.05, n[1])
          : 0
    qx += n[0] * hold
    qy += n[1] * hold
    qz += n[2] * hold
    dx = qx - px
    dy = qy - py
    dz = qz - pz
    // On the body below the head a strand does not slide along as a bead on a wire: it loses
    // its run sideways there and drapes over the shoulder, the way it is combed.
    if (d < offset && py < 0.4) dx *= 0.4
    l = plainLength3(dx, dy, dz)
    dx /= l
    dy /= l
    dz /= l
    px += dx * STEP
    py += dy * STEP
    pz += dz * STEP
    free = d > offset + 0.015
    spine.push([px, py, pz])
    out.push([...n])
  }
  return { spine, out }
}

// Roots: points spread evenly over a sphere (a Fibonacci spiral), placed on the skull and
// pulled onto the bust's surface, kept where they lie above the hairline.
export function roots(count: number, offset: number) {
  const found: { root: Triple; normal: Triple }[] = [],
    n: Triple = [0, 0, 0]
  for (let k = 0; k < count; k++) {
    const y = 1 - (2 * (k + 0.5)) / count,
      r = Math.sqrt(1 - y * y),
      a = GOLDEN_ANGLE * k + offset
    const d = [Math.cos(a) * r, y, Math.sin(a) * r]
    const angle = Math.abs(Math.atan2(d[0], d[2])) * RAD2DEG
    if (d[1] < hairline(angle)) continue
    let p: Triple = [
      SKULL[0] + d[0] * SKULL[3],
      SKULL[1] + d[1] * SKULL[4],
      SKULL[2] + d[2] * SKULL[5],
    ]
    for (let it = 0; it < 6; it++) {
      const s = bust(...p)
      gradient(bust, ...p, n)
      p = [p[0] - n[0] * s, p[1] - n[1] * s, p[2] - n[2] * s]
    }
    found.push({ root: p, normal: gradient(bust, ...p, [0, 0, 0]) })
  }
  return found
}
// The lock a root grows in: the patch of scalp about two centimetres across that holds it, by
// the root's direction from the skull's centre in steps of 0.2 round the head and 0.2 up it.
// `k` draws a number in [0, 1) of that lock, the same for every strand of it.
function lockOf(root: Triple, k: number) {
  const [dx, dy, dz] = fromSkull(root)
  const round = Math.round(Math.atan2(dx, dz) / 0.2),
    up = Math.round(dy / plainLength3(dx, dy, dz) / 0.2)
  return sineHash(round * 16 + up, k)
}
/** The phase and the period, in metres, of the waves of the lock `root` grows in: each lock has its
 *  own, so that the hair waves in locks rather than as one corrugated sheet. */
export const lockWave = (root: Triple) => ({
  phase: (lockOf(root, 1) - 0.5) * 3,
  period: 0.07 * (0.8 + 0.4 * lockOf(root, 2)),
})

/** Waves set in the hair `grown` from `root`: each strand lifted off the head and let back by the
 *  height, not at all on the crown and fully from the jaw down, by the wave `phase`, `lift` metres
 *  and a `period` in metres. */
export function wave(
  { spine, out }: Grown,
  { phase, lift, period }: { phase: number; lift: number; period: number },
) {
  return spine.map(([x, y, z], s): Triple => {
    const n = out[s]
    const a =
      lift *
      smooth(0.06, 0.2, s * STEP) *
      smooth(0.52, 0.4, y) *
      Math.sin((y * 6.28) / period + phase)
    let [px, py, pz] = [x + n[0] * a, y + n[1] * a, z + n[2] * a]
    const d = keptOff(px, py, pz)
    if (d < 0.002) {
      px += n[0] * (0.002 - d)
      py += n[1] * (0.002 - d)
      pz += n[2] * (0.002 - d)
    }
    return [px, py, pz]
  })
}
