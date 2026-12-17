import type { Locale } from '../../content/locale.ts'
import { courseEntries } from '../../content/course/page.ts'
import { mosaicEntries, writtenEntries } from '../examples/list.ts'

/** The example the home runs live at its top: a city street two kilometres long, walked through,
 *  the engine's streaming at first sight. */
export const HERO_EXAMPLE = 'long-district'

/** The hero's page, served by the site. */
export const heroFile = writtenEntries.find(({ id }) => id === HERO_EXAMPLE)!.file

/** The examples under the editor: each one's scene downloads as a project the editor opens. */
export const EDITOR_PREVIEWS = [
  'walk-through-a-temple',
  'glass-on-the-table',
  'a-terrain-from-a-height-map',
  'a-forest-of-one-tree',
  'a-room-lit-in-advance',
]

/** The lessons' grid, step by step: the columns from each width, the rows they show (four on a
 *  phone, three in two columns, then two), and the grid's and the visibility classes, written
 *  whole for the stylesheet's scan. */
export const LESSON_STEPS = [
  { columns: 1, grid: 'grid-cols-1', rows: 4, show: 'block', hide: 'hidden' },
  { columns: 2, grid: '@xl:grid-cols-2', rows: 3, show: '@xl:block', hide: '@xl:hidden' },
  { columns: 3, grid: '@4xl:grid-cols-3', rows: 2, show: '@4xl:block', hide: '@4xl:hidden' },
  {
    columns: 4,
    grid: '@[75rem]:grid-cols-4',
    rows: 2,
    show: '@[75rem]:block',
    hide: '@[75rem]:hidden',
  },
  {
    columns: 5,
    grid: '@[94rem]:grid-cols-5',
    rows: 2,
    show: '@[94rem]:block',
    hide: '@[94rem]:hidden',
  },
  {
    columns: 6,
    grid: '@[112rem]:grid-cols-6',
    rows: 2,
    show: '@[112rem]:block',
    hide: '@[112rem]:hidden',
  },
] as const

/** The grid's columns at every width, from the same steps as the cards shown. */
export const LESSON_COLUMNS = LESSON_STEPS.map(({ grid }) => grid).join(' ')

/** How many of `count` lessons a step shows: its rows, but only whole ones. */
const lessonsShown = (count: number, { columns, rows }: (typeof LESSON_STEPS)[number]) =>
  Math.min(rows, Math.floor(count / columns)) * columns

/** The classes that show lesson `index` of `count` only where its row is full: wider screens get
 *  more columns and more cards, never a row with a hole. */
export function lessonVisibility(index: number, count: number): string {
  const classes: string[] = []
  // A card shows by default: the first step adds a class only to hide it.
  let shown = true
  for (const step of LESSON_STEPS) {
    const visible = index < lessonsShown(count, step)
    if (visible !== shown) classes.push(visible ? step.show : step.hide)
    shown = visible
  }
  return classes.join(' ')
}

/** The most chapters the home shows, the widest step's two rows: the course's first ones, in
 *  order; a narrower screen shows fewer, always whole rows (`lessonVisibility`). */
const LESSON_COUNT = Math.max(...LESSON_STEPS.map(({ columns, rows }) => columns * rows))

/** The course's first chapters in `locale`, in order. */
export const lessonsOf = (locale: Locale) => courseEntries(locale).slice(0, LESSON_COUNT)

/** How many examples the gallery holds: every ready one the home would show. */
export const exampleCount = mosaicEntries.length

/** The reference's entries the home shows as cards, each with its sentence (`home.install`): four,
 *  the next four too on the widest screens (`HomeReference`). */
export const API_ENTRIES = [
  { name: 'createWorld', key: 'apiCreateWorld' },
  { name: 'geometry', key: 'apiGeometry' },
  { name: 'material', key: 'apiMaterial' },
  { name: 'light', key: 'apiLight' },
  { name: 'camera', key: 'apiCamera' },
  { name: 'effect', key: 'apiEffect' },
  { name: 'texture', key: 'apiTexture' },
  { name: 'animation', key: 'apiAnimation' },
] as const

/** The line that installs the engine in a project. */
export const NPM_COMMAND = 'npm install trillion3d'

/** The first scene's script: a world, a lit green cube to turn with the mouse. */
export const SCENE_SCRIPT = `import { createWorld, geometry, light, material, object } from 'trillion3d';

const world = createWorld('view', { controls: 'orbit' });
const paint = material.meshStandard({ color: '#3d8bd9' });
const cube = object.mesh(geometry.box(1, 1, 1), paint);
const sun = light.directional({ intensity: 3, position: [5, 10, 2] });
world.scene.add(cube);
world.scene.add(sun);
world.scene.add(light.ambient({ intensity: 0.4 }));
world.camera.position.set(2, 2, 3);
world.camera.lookAt(0, 0, 0);`

/** The same scene in one page, the engine from its CDN as the install guide gives it. */
export const FIRST_SCENE = `<canvas id="view" style="width: 100%; height: 90vh"></canvas>
<script type="importmap">
  { "imports": {
    "trillion3d": "https://unpkg.com/trillion3d@1/dist/trillion3d.module.js"
  } }
</script>
<script type="module">
${SCENE_SCRIPT.replace(/^(?=.)/gm, '  ')}
</script>`
