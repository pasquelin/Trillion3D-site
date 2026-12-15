// The settings panel on the bench's page document (`bench/dawn/page/dom.ts`): its rows as the
// pages and the bench's play find them, its folding groups, its readouts below the rows, and the
// values a page writes into its fields.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installBrowser } from '#engine/bench/dawn/page/dom.ts'

installBrowser({ width: 640, height: 360, ratio: 1 }, 'file:///example.html', [], [])
const { controls } = await import('./controls.ts')
const { overlay } = await import('./overlay.ts')
const { readout } = await import('./readout.ts')

/** The panel `controls` drew last. */
const lastPanel = () => overlay().lastElementChild!

test('a flat panel: its rows in order under `[data-rows]`, the readouts below them', () => {
  controls({ speed: [0, 10, 5], go: () => {} })
  readout('frames')
  const panel = lastPanel()
  const rows = panel.querySelector('[data-rows]')!
  assert.deepEqual(
    [...rows.children].map((row) => row.tagName),
    ['LABEL', 'BUTTON'],
  )
  const foot = panel.querySelector('[data-panel]')!
  assert.equal(foot.children[0], rows)
  assert.equal(foot.children[1].tagName, 'P', 'the readout beside the rows, not among them')
})

test('groups fold under their titles, their values beside the others', () => {
  const told: (string | undefined)[] = []
  const values = controls(
    {
      light: { hour: [4, 20, 12], noon: () => {} },
      wind: { gusts: true, colour: '#AABBCC' },
      loose: ['a', 'b'],
    },
    (_, key) => told.push(key),
  )
  assert.deepEqual({ ...values }, { hour: 12, gusts: true, colour: '#aabbcc', loose: 'a' })
  assert.deepEqual(told, [undefined])
  const groups = [...lastPanel().querySelectorAll('details details')]
  assert.deepEqual(
    groups.map((group) => group.querySelector('summary')!.textContent),
    ['Light', 'Wind'],
  )
  assert.deepEqual(
    groups.map((group) => group.hasAttribute('open')),
    [true, false],
    'the first group open, the others folded',
  )
  const inner = groups[0].querySelector('[data-rows]')!
  assert.deepEqual(
    [...inner.children].map((row) => row.tagName),
    ['LABEL', 'BUTTON'],
    "a group's rows a column the bench's play reads as the panel's",
  )
})

test('a panel refuses a group in a group, a key declared twice, and `set` as a key', () => {
  assert.throws(() => controls({ outer: { inner: { deep: true } } as never }), /another group/)
  assert.throws(() => controls({ one: { twice: true }, two: { twice: false } }), /declared twice/)
  assert.throws(() => controls({ set: true }), /panel's own call/)
  assert.throws(() => controls({ empty: {} }), /at least one control/)
})

test("`set` writes a setting into its field, the page's onChange run only when asked", () => {
  const told: (string | undefined)[] = []
  const values = controls(
    { group: { hour: [4, 20, 12, 0.05], lit: false }, pick: ['a', 'b'], tint: '#000000' },
    (_, key) => told.push(key),
  )
  const panel = lastPanel()
  values.set('hour', 13.5, { onChange: false })
  assert.equal(values.hour, 13.5)
  assert.equal(panel.querySelector('input')!.value, '13.5')
  assert.equal(panel.querySelector('output')!.textContent, '13.50')
  assert.deepEqual(told, [undefined], 'a quiet write tells the page nothing')

  values.set('pick', 'b', { onChange: true })
  values.set('lit', true, { onChange: true })
  values.set('tint', '#FF8800', { onChange: true })
  assert.deepEqual(told, [undefined, 'pick', 'lit', 'tint'])
  assert.equal(panel.querySelector('select')!.value, 'b')
  assert.equal(values.tint, '#ff8800')
  assert.deepEqual(Object.keys(values), ['hour', 'lit', 'pick', 'tint'], '`set` is no value')

  assert.throws(() => values.set('hour', 30, { onChange: false }), /slider from 4 to 20/)
  assert.throws(() => values.set('pick', 'c', { onChange: false }), /choice of a, b/)
  assert.throws(
    () => values.set('nothing' as never, 1 as never, { onChange: false }),
    /no such setting/,
  )
  assert.throws(() => values.set('hour', 5, {} as never), /say whether/)
})
