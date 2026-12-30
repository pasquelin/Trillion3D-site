import type { Random } from '../kit/random.ts'
import type { Triple } from './bust.ts'
import { grow, lockWave, roots, wave } from './grow.ts'

/** The hair strand by strand, `count` of them at most, their numbers drawn from `next`: the same
 *  parting, combing and waves as the cards', each strand its points from the root to the tip. */
export function growStrands(count: number, next: Random): Triple[][] {
  return roots(count, 0.35).map(({ root, normal }) => {
    const grown = grow(root, normal, 0.42 * (0.84 + 0.3 * next()), 0.002 + 0.011 * next())
    // Each strand waves with its lock, a little out of step.
    const lock = lockWave(root),
      phase = lock.phase + (next() - 0.5) * 0.5,
      lift = 0.006 + 0.004 * next()
    return wave(grown, { phase, lift, period: lock.period })
  })
}

/** A short cut, `count` hairs at most, their numbers drawn from `next`: each stands off the scalp,
 *  leans back and down, and curls over a little, 9 to 16 mm long, four points from root to tip. */
export function growCrop(count: number, next: Random): Triple[][] {
  return roots(count, 0.35).map(({ root, normal }) => {
    const long = 0.009 + 0.007 * next()
    const lean = [0.7 * (next() - 0.5), -0.45 + 0.6 * (next() - 0.5), -0.55 + 0.6 * (next() - 0.5)]
    return [0, 1, 2, 3].map((step) => {
      const along = step / 3
      return [0, 1, 2].map(
        (axis) => root[axis] + long * along * (normal[axis] + lean[axis] * along),
      ) as Triple
    })
  })
}
