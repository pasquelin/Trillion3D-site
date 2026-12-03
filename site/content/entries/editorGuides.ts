import type { PortalEntry } from '../model.ts'

/** Guides of three doors of the engine's API an editor is built on: pick, move, save. */
const GUIDE = { section: 'guides', kind: 'Guide' }

export const EDITOR_GUIDES: PortalEntry[] = [
  {
    ...GUIDE,
    id: 'pick-with-the-pointer',
    title: 'Pick an object with the pointer',
    description:
      '`world.raycast` returns the nearest object under a canvas point: the node the page added, the point and normal hit, the distance.',
    html: `<p>The test runs on the CPU over the scene's own geometry: triangle meshes triangle by triangle, a loaded model on its box, lines and points never. Hidden subtrees and <code>helper</code> marks are skipped. See it in <a href="#/en/examples/click-to-pick">Click to pick</a>.</p>`,
    example: `world.canvas.addEventListener('click', (event) => {
  const hit = world.raycast({ x: event.offsetX, y: event.offsetY });
  if (hit) hit.object.material.color.set('#ffb347');
});`,
  },
  {
    ...GUIDE,
    id: 'move-with-handles',
    title: 'Move, turn and scale with handles',
    description:
      '`controls.transform(world)` puts handles on one object; a drag writes its pose through its parents, and the camera rests meanwhile.',
    html: `<p>Modes <code>translate</code>, <code>rotate</code> and <code>scale</code>, world or local axes, optional steps. The events <code>dragStart</code> and <code>dragEnd</code> frame one drag — one undo step. See it in <a href="#/en/examples/move-rotate-scale-gizmo">Move, rotate, scale</a>.</p>`,
    example: `const gizmo = controls.transform(world).attach(crate);
gizmo.setMode('rotate');
gizmo.snap = { rotate: Math.PI / 12 };
gizmo.addEventListener('dragEnd', () => undoSteps.push(crate.quaternion.clone()));`,
  },
  {
    ...GUIDE,
    id: 'save-and-open-a-scene',
    title: 'Save and open a scene',
    description:
      '`scene.toJSON(camera)` writes the scene as plain versioned JSON; `scene.fromJSON(json, camera)` builds it again.',
    html: `<p>Shapes are stored by the call that built them, materials by their values, loaded models by their address — never inlined — and <code>helper</code> marks not at all. Another format version is refused by name. See it in <a href="#/en/examples/save-the-scene">Save the scene</a>.</p>`,
    example: `const saved = JSON.stringify(world.scene.toJSON(world.camera));
// … later, or in another page:
await world.scene.fromJSON(JSON.parse(saved), world.camera);`,
  },
]
