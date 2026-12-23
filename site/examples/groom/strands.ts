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
    const spine = wave(grown, { phase, lift, period: lock.period })
    // Every second point draws the same curve.
    return spine.filter((_, k) => k % 2 === 0 || k === spine.length - 1)
  })
}
