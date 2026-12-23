import type { Random } from '../kit/random.ts'
import type { Triple } from './bust.ts'
import { grow, lockOf, roots, wave } from './grow.ts'

/** The hair strand by strand, `count` of them at most, their numbers drawn from `next`: the same
 *  parting, combing and waves as the cards', each strand its points from the root to the tip. */
export function growStrands(count: number, next: Random): Triple[][] {
  return roots(count, 0.35).map(({ root, normal }) => {
    const grown = grow(root, normal, 0.42 * (0.84 + 0.3 * next()), 0.002 + 0.011 * next())
    // A lock's phase and period are its own; each strand of it is a little out of step.
    const phase = (lockOf(root, 1) - 0.5) * 3 + (next() - 0.5) * 0.5
    const period = 0.07 * (0.8 + 0.4 * lockOf(root, 2)),
      lift = 0.006 + 0.004 * next()
    const spine = wave(grown, { phase, lift, period })
    // Every second point draws the same curve.
    return spine.filter((_, k) => k % 2 === 0 || k === spine.length - 1)
  })
}
