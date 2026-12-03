// The still life saved as glTF in its page, on the mock device: the file it writes holds every
// piece — the meshes, their materials and the crate's picture, the ball's morph target, the lamp's
// skin and its light — and nothing is left out; a pose changed in the panel is the pose the file
// holds, and the panel's buttons hand the reader the .glb, or the .gltf and its .bin.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runExample, type ExamplePage } from './page.ts'

/** The files the page handed the reader, by name, as `<a download>` clicks. */
function downloads() {
  const names: string[] = []
  const click = HTMLElement.prototype.click
  HTMLElement.prototype.click = function (this: HTMLAnchorElement) {
    if (this.download) names.push(this.download)
  }
  return { names, restore: () => (HTMLElement.prototype.click = click) }
}

/** The page's export written again after a change: the readout of the file reads `value`. */
const written = (page: ExamplePage, label: string, value: string) =>
  page.until(() => page.readout(label) === value, `${label} written as ${value}`, 120)

test('the still life saved as glTF holds every piece, posed as the panel sets it', async (t) => {
  const page = await runExample('a-scene-saved-as-gltf')
  t.after(() => page.close())
  assert.equal(page.banner().title, 'A scene saved as glTF')
  await page.until(() => page.readout('Nodes') !== '', 'the first export', 300)
  const counts = Object.fromEntries(
    ['Meshes', 'Materials', 'Pictures (PNG)', 'Morph targets', 'Skins', 'Lights'].map((label) => [
      label,
      Number(page.readout(label)),
    ]),
  )
  assert.deepEqual(counts, {
    Meshes: 7,
    Materials: 6,
    'Pictures (PNG)': 1,
    'Morph targets': 1,
    Skins: 1,
    Lights: 1,
  })
  assert.equal(page.readout('Left out'), '0', 'glTF holds every piece')
  assert.equal(page.readout('Spikes in the file'), '0.60')
  assert.equal(page.readout('Bend in the file'), '35°')

  page.set('Spikes (morph)', 0.25)
  await written(page, 'Spikes in the file', '0.25')
  page.set('Lamp bend (°)', -20)
  await written(page, 'Bend in the file', '-20°')

  const files = downloads()
  t.after(files.restore)
  page.press('Save as .glb')
  await page.until(() => /^still-life\.glb · \d+ kB$/.test(page.readout('Last saved')), 'the .glb')
  page.press('Save as .gltf + .bin')
  await page.until(() => page.readout('Last saved').startsWith('still-life.gltf'), 'the .gltf')
  assert.deepEqual(files.names, ['still-life.glb', 'still-life.gltf', 'still-life.bin'])
  assert.deepEqual(page.errors, [])
})
