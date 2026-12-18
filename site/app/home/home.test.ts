// The home's picks: its mosaic shows the gallery's ready examples only, never a chart of the engine,
// and its lessons fill whole rows at every column count.
import assert from 'node:assert/strict'
import test from 'node:test'
import roadmap from '../../content/gallery-roadmap.json' with { type: 'json' }
import { CHAPTERS } from '../../content/course/code.ts'
import { EXAMPLE_THUMBNAILS } from '../examples/thumbnails.inline.ts'
import { MOSAIC_BANDS } from './mosaic.ts'
import { LESSON_STEPS, lessonsOf, lessonVisibility } from './picks.ts'

test("every tile of the home's mosaic is a ready example of the gallery, captured", () => {
  const entries = roadmap.entries as { id: string; status?: string }[]
  const ready = new Set(entries.filter(({ status }) => !status).map(({ id }) => id))
  const captured = new Set<string>(EXAMPLE_THUMBNAILS)
  for (const { ids } of MOSAIC_BANDS)
    for (const id of ids) {
      assert.ok(ready.has(id), `${id} is not a ready example of the gallery roadmap`)
      assert.ok(captured.has(id), `${id} has no thumbnail`)
    }
})

/** Whether a card of `classes` shows at the `step`th step: shown unless hidden, each step's own
 *  class overriding the narrower ones'. */
const visibleAt = (classes: string, step: number) =>
  LESSON_STEPS.slice(0, step + 1).reduce((visible, { show, hide }) => {
    const names = classes.split(' ')
    return names.includes(hide) ? false : names.includes(show) ? true : visible
  }, true)

for (const count of new Set([CHAPTERS.length, 12, 10, 7, 5, 3]))
  test(`${count} lessons fill whole rows at every column count, the first ones shown`, () => {
    for (const [step, { columns, rows }] of LESSON_STEPS.entries()) {
      const shown = Array.from({ length: count }, (_, card) =>
        visibleAt(lessonVisibility(card, count), step),
      )
      const total = shown.filter(Boolean).length
      assert.equal(total % columns, 0, `${total} cards in ${columns} columns`)
      assert.equal(total, Math.min(rows, Math.floor(count / columns)) * columns)
      assert.deepEqual(
        shown,
        Array.from({ length: count }, (_, card) => card < total),
      )
    }
  })

test("the home's lessons are the course's first chapters, two rows of the widest grid", () => {
  const widest = LESSON_STEPS.at(-1)!
  assert.equal(lessonsOf('en').length, Math.min(CHAPTERS.length, widest.columns * widest.rows))
})
