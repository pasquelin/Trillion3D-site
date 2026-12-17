import { hideable, overlay } from './overlay.ts'
import { perFrame } from './perFrame.ts'
import { exampleWord, kitWord, labelOf } from './words.ts'

// The declared settings and their values are the bench kit's (`bench/kit/index.ts`): one home.
// The site's panel adds its groups (`ControlGroup`), which the bench's headless panel never draws.
import type { ControlSpec, ControlValues } from '#engine/bench/kit/index.ts'
export type { ControlSpec, ControlValues }

/** A folding group of settings: its own controls, declared as the panel's are. */
type ControlGroup = { readonly [key: string]: ControlSpec }

/** What a panel declares under each key: a control, or a group of them. */
type PanelSpec = ControlSpec | ControlGroup

/** The specs of `Specs` with every group's controls lifted beside the ungrouped ones. */
type Flat<Specs> = {
  [Key in keyof Specs as Specs[Key] extends ControlSpec ? Key : never]: Specs[Key]
} & Merged<
  { [Key in keyof Specs]: Specs[Key] extends ControlSpec ? never : Specs[Key] }[keyof Specs]
>

/** One object of every group of the union: `A | B` read as `A & B`. */
type Merged<Union> = (Union extends unknown ? (each: Union) => void : never) extends (
  all: infer All,
) => void
  ? All
  : never

/** The panel's live values, a key a setting however it is grouped, and the call that writes one
 *  from the page (`set`). */
type PanelValues<Specs> = ControlValues<Flat<Specs>> & {
  /** Gives the setting `key` its `value`, shown in its field; the page's `onChange` runs with
   *  `key` when `onChange` is `true`, as after the reader's own change, and not when `false`. */
  readonly set: <Key extends keyof ControlValues<Flat<Specs>>>(
    key: Key,
    value: ControlValues<Flat<Specs>>[Key],
    options: { onChange: boolean },
  ) => void
}

/** One control as the panel draws it. */
type Control =
  | { kind: 'slider'; key: string; label: string; min: number; max: number; step: number }
  | { kind: 'colour'; key: string; label: string }
  | { kind: 'note'; key: string; label: string; text: string }
  | { kind: 'toggle'; key: string; label: string }
  | { kind: 'choice'; key: string; label: string; options: readonly string[]; shown: string[] }
  | { kind: 'button'; key: string; label: string; press: () => void }
  | { kind: 'group'; key: string; label: string; controls: Control[] }

type Value = number | string | boolean

const isSlider = (spec: readonly (number | string)[]): spec is readonly number[] =>
  typeof spec[0] === 'number'

/** A colour as a panel takes it: `'#rrggbb'`. */
const COLOUR = /^#[0-9a-f]{6}$/i

const isGroup = (spec: PanelSpec): spec is ControlGroup =>
  typeof spec === 'object' && !Array.isArray(spec)

/** A control's label: the example's word for its key, else, for a numbered key (`lamp2`), the
 * word for its stem and the number, else the key humanised. */
function labelFor(key: string) {
  const [, stem = '', number] = /^(.*?)(\d+)$/.exec(key) ?? []
  const numbered = number && exampleWord('', 'controls', stem)
  return exampleWord(numbered ? `${numbered} ${number}` : labelOf(key), 'controls', key)
}

/** Reads the declared specs into the controls to draw and the values they start at. Labels,
 * choices and notes read in the page's language (`<id>.controls.<key>`,
 * `<id>.choices.<key>.<value>`); the values stay the declared identifiers. A group's title is its
 * key's word, as a control's label; its controls' values sit beside the others', so every key of
 * the panel, grouped or not, is its own. */
function describe(
  specs: Readonly<Record<string, PanelSpec>>,
  values: Record<string, Value> = {},
  taken = new Set<string>(),
  inGroup = false,
) {
  const controls: Control[] = []
  for (const [key, spec] of Object.entries(specs)) {
    if (key === 'set') throw new Error(`${key}: the panel's own call; name the control otherwise`)
    if (taken.has(key)) throw new Error(`${key}: declared twice in the panel`)
    taken.add(key)
    const label = labelFor(key)
    if (typeof spec === 'function') controls.push({ kind: 'button', key, label, press: spec })
    else if (typeof spec === 'boolean') {
      controls.push({ kind: 'toggle', key, label })
      values[key] = spec
    } else if (typeof spec === 'string' && !spec.startsWith('#'))
      controls.push({ kind: 'note', key, label, text: exampleWord(spec, 'controls', key) })
    else if (typeof spec === 'string') {
      if (!COLOUR.test(spec)) throw new Error(`${key}: a colour is '#rrggbb'`)
      controls.push({ kind: 'colour', key, label })
      values[key] = spec.toLowerCase()
    } else if (isGroup(spec)) {
      if (inGroup) throw new Error(`${key}: a group holds controls, not another group`)
      const inner = describe(spec, values, taken, true).controls
      if (!inner.length) throw new Error(`${key}: a group needs at least one control`)
      controls.push({ kind: 'group', key, label, controls: inner })
    } else if (isSlider(spec)) {
      const [min, max, value, step = 10 ** Math.floor(Math.log10((max - min) / 100))] = spec
      if (!(min < max) || value < min || value > max)
        throw new Error(`${key}: a slider is [min, max, value], the value between the two`)
      controls.push({ kind: 'slider', key, label, min, max, step })
      values[key] = value
    } else {
      if (!spec.length) throw new Error(`${key}: a choice needs at least one option`)
      const shown = spec.map((option) => exampleWord(option, 'choices', key, option))
      controls.push({ kind: 'choice', key, label, options: spec, shown })
      values[key] = spec[0]
    }
  }
  return { controls, values }
}

/** A slider's value as printed beside it: as many decimals as its step carries, three at most. */
function printed(value: number, step: number): string {
  let decimals = 0
  while (decimals < 3 && Math.abs(step * 10 ** decimals - Math.round(step * 10 ** decimals)) > 1e-9)
    decimals++
  return value.toFixed(decimals)
}

/** Why `value` is not one the control takes, `null` where it is one. */
function refused(control: Control, value: unknown): string | null {
  const { key } = control
  if (control.kind === 'toggle')
    return typeof value === 'boolean' ? null : `${key} is a toggle: true or false`
  if (control.kind === 'colour')
    return typeof value === 'string' && COLOUR.test(value) ? null : `${key} is a colour: '#rrggbb'`
  if (control.kind === 'slider')
    return typeof value === 'number' && value >= control.min && value <= control.max
      ? null
      : `${key} is a slider from ${control.min} to ${control.max}`
  if (control.kind === 'choice')
    return control.options.includes(value as string)
      ? null
      : `${key} is a choice of ${control.options.join(', ')}`
  return `${key} holds no value`
}

/** A drawn control: its element, and, for a setting, what shows a value the page gives it. */
interface Field {
  element: HTMLElement
  show?: (value: Value) => void
}

/** A drawn control as the panel finds it again by its key: what `set` checks, shows and runs. */
type Drawn = { control: Control; field: Field; run: (now?: boolean) => void }

/** The class of a column of rows, the panel's and each group's. */
const ROWS = 'flex flex-col gap-2'

function field(
  control: Control,
  values: Record<string, unknown>,
  changed: (key: string) => void,
  fields: Map<string, Drawn>,
  open: boolean,
): Field {
  const run = perFrame(() => changed(control.key), requestAnimationFrame)
  // A drag's `input` runs once a frame; the `change` that ends it, or a click, at once.
  const set = (value: unknown, now = true) => {
    values[control.key] = value
    run(now)
  }
  const made = drawn()
  fields.set(control.key, { control, field: made, run })
  return made

  function drawn(): Field {
    if (control.kind === 'group') {
      // A folding group: its title the summary a click, Enter or Space opens and closes, as tall
      // as a finger (44 px) under a finger and as tight as a row under a mouse; its rows a column
      // of their own the bench's play reads as the panel's.
      const group = document.createElement('details')
      group.toggleAttribute('open', open)
      const title = document.createElement('summary')
      title.className =
        'cursor-pointer select-none py-1 text-xs font-semibold pointer-coarse:py-3.5'
      title.textContent = control.label
      // A click leaves the keys to the scene; Enter or Space keeps the focus where it is.
      title.addEventListener('click', (event) => {
        if (event.detail) title.blur()
      })
      const rows = document.createElement('div')
      rows.className = ROWS
      rows.dataset.rows = ''
      for (const inner of control.controls)
        rows.append(field(inner, values, changed, fields, false).element)
      group.append(title, rows)
      return { element: group }
    }
    if (control.kind === 'note') {
      const line = document.createElement('p')
      line.className = 'text-xs opacity-80'
      line.textContent = control.text
      return { element: line }
    }
    if (control.kind === 'button') {
      const button = document.createElement('button')
      button.className = 'btn btn-xs btn-primary btn-outline w-full'
      button.textContent = control.label
      button.onclick = control.press
      return { element: button }
    }
    const row = document.createElement('label')
    row.className = 'flex items-center gap-2'
    const name = document.createElement('span')
    name.className = 'w-24 shrink-0 truncate text-xs'
    name.textContent = control.label
    row.append(name)
    if (control.kind === 'choice') {
      const select = document.createElement('select')
      // Named by its setting: a field the browser can tell apart from the others (autofill).
      select.name = control.key
      select.className = 'select select-xs min-w-0 flex-1'
      select.append(...control.options.map((option, at) => new Option(control.shown[at], option)))
      select.onchange = () => {
        set(select.value)
        select.blur() // the keys back to the scene: a focused list takes W and the arrows
      }
      row.append(select)
      return { element: row, show: (value) => (select.value = String(value)) }
    }
    const input = document.createElement('input')
    input.name = control.key
    row.append(input)
    if (control.kind === 'toggle') {
      input.type = 'checkbox'
      input.className = 'toggle toggle-xs toggle-primary'
      input.checked = Boolean(values[control.key])
      input.onchange = () => set(input.checked)
      return { element: row, show: (value) => (input.checked = Boolean(value)) }
    }
    if (control.kind === 'colour') {
      input.type = 'color'
      input.className = 'h-6 w-10 cursor-pointer rounded border-0 bg-transparent p-0'
      input.value = String(values[control.key])
      input.oninput = () => set(input.value, false)
      input.onchange = () => set(input.value)
      return { element: row, show: (value) => (input.value = String(value)) }
    }
    const { min, max, step } = control
    Object.assign(input, { type: 'range', min, max, step, value: values[control.key] })
    input.className = 'range range-xs range-primary min-w-0 flex-1'
    const shown = document.createElement('output')
    shown.className = 'w-10 text-right text-xs tabular-nums'
    const show = () => (shown.textContent = printed(input.valueAsNumber, step))
    input.oninput = () => (show(), set(input.valueAsNumber, false))
    input.onchange = () => set(input.valueAsNumber)
    show()
    row.append(shown)
    return {
      element: row,
      // The value printed as given: the field may snap it to its step, the page's value stays.
      show: (value) => {
        input.value = String(value)
        shown.textContent = printed(Number(value), step)
      },
    }
  }
}

type OnChange<Specs> = (values: PanelValues<Specs>, key?: keyof ControlValues<Flat<Specs>>) => void

/**
 * A settings panel in the top-right corner of the example, one row per declared control, its
 * kind read from the value: `[min, max, value]` or `[min, max, value, step]` a slider,
 * `'#rrggbb'` a colour, any other text a line of help, `true`/`false` a toggle, `['a', 'b', …]` a
 * choice starting on its first option, a function a button — and an object of such controls a
 * group, its title the key's word (`<id>.controls.<key>`) a click, Enter or Space folds or opens:
 * the first group of the panel starts open, the others folded. A group holds no group; every key
 * of the panel, grouped or not, is its own, and its value sits under it in the returned object.
 *
 * The returned object holds the live values; `onChange(values, key)` runs once at start, with no
 * key, then after every change. Its `set(key, value, { onChange })` writes a setting from the
 * page — a preset moving a slider — and shows it in its field, the page's `onChange` run with
 * the key or not as asked. A panel taller than the frame scrolls its controls, its readouts
 * (`readout.ts`) kept in view at its foot. The page hosting the example shows or hides it, and
 * the stats corner (`stats.ts`), by posting `{ type: 'trillion3d:controls', visible }`;
 * standalone, they are shown.
 */
export function controls<const Specs extends Record<string, PanelSpec>>(
  specs: Specs,
  onChange: OnChange<Specs> = () => {},
): PanelValues<Specs> {
  const { controls: declared, values } = describe(specs)
  const fields = new Map<string, Drawn>()
  const live = values as PanelValues<Specs>
  // Not one of the values: a page that lists them (`Object.keys`) reads its settings alone.
  Object.defineProperty(live, 'set', {
    value: (key: string, value: Value, options: { onChange: boolean }) => {
      const found = fields.get(key)
      if (!found || !found.field.show) throw new Error(`set ${key}: the panel has no such setting`)
      if (typeof options?.onChange !== 'boolean')
        throw new Error(`set ${key}: say whether the page's onChange runs ({ onChange: true })`)
      const why = refused(found.control, value)
      if (why) throw new Error(`set ${key}: ${why}`)
      // A colour is held as the reader's picker holds it: lower case.
      values[key] = found.control.kind === 'colour' ? String(value).toLowerCase() : value
      found.field.show(values[key])
      if (options.onChange) found.run(true)
    },
  })
  const box = document.createElement('details')
  box.className =
    'pointer-events-auto absolute top-3 end-3 w-64 max-w-[calc(100vw-1.5rem)] card bg-base-100/85 text-sm shadow-xl backdrop-blur'
  box.toggleAttribute('open', innerWidth >= 640)
  const title = document.createElement('summary')
  title.className = 'cursor-pointer select-none px-3 py-2 font-semibold'
  title.textContent = kitWord('panel', 'controls')
  // The panel's foot: its controls, scrolling once taller than the frame below the title (0.75 rem
  // above the box, 2.25 rem of title, 0.75 rem below), then the readouts, always in view. The
  // scrolled column reaches 0.25 rem past each side, padded back, so a focused field's ring shows.
  const body = document.createElement('div')
  body.className = 'flex max-h-[calc(100dvh-3.75rem)] flex-col gap-2 px-3 pb-3'
  body.dataset.panel = ''
  const rows = document.createElement('div')
  rows.className = `${ROWS} -m-1 min-h-0 overflow-y-auto overscroll-contain p-1`
  rows.dataset.rows = ''
  const firstGroup = declared.find((control) => control.kind === 'group')
  for (const control of declared)
    rows.append(
      field(control, values, (key) => onChange(live, key as never), fields, control === firstGroup)
        .element,
    )
  body.append(rows)
  box.append(title, body)
  overlay().append(box)
  hideable(box)
  onChange(live)
  return live
}

/**
 * Kept for the pages that call it after `controls`: it draws nothing. The world's view mode, each
 * named in the page's language (`kit.views`, `kit.viewHints`), and its cut's freeze are chosen in
 * the stats panel (`stats.ts`), on every example and whatever tab it shows.
 */
export function viewModes(world: unknown) {
  void world
}
