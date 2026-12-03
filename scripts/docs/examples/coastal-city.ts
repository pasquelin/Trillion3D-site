import { writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { HlodOptions } from '#engine/packages/sdk-core/src/contracts/hlodOptions.ts'
import type { PartitionJobOptions } from '#engine/packages/sdk-core/src/contracts/partitionOptions.ts'
import { yaw } from './gltf-scene.ts'
import { mm } from './island-world.ts'
import { writeCityModels } from './coastal-city-meshes.ts'
import { cityLayout, MODULES } from './coastal-city-plan.ts'

/**
 * `coastal-city`: an invented port city of some 2 × 2 km for a car chase, its layout worked out
 * from one seed (`coastal-city-plan.ts`) — streets and avenues on a grid, downtown towers round a
 * crowned skyscraper, residential blocks in their 1970s dress, steep hills whose intersections
 * launch a car and a lookout on their summit, a park and its fountain, a promenade and its
 * pleasure pier, a suspension bridge over the bay to a peninsula of warehouses, a fishing harbour
 * and a lighthouse —, written as a world file, `city.t3dworld`, that places forty-nine models
 * (`coastal-city-meshes.ts`) as some six thousand actors, the far field's farms, villages and woods
 * among them. The compiler cuts it into the cells of
 * two grids (`COASTAL_CITY_PARTITION`) and builds five levels of HLOD over them
 * (`COASTAL_CITY_HLOD`). Everything collides with its own triangles, the ground as height fields:
 * a world places no declared body.
 *
 * Not cooked, the page's to make from the plan written beside the scene's folder
 * (`city-plan.json`, read by `site/examples/chase/cityPlan.ts`): the sea, at its level over the
 * seabed the ground falls to past the quays; the signals' heads, whose lights change; the street
 * furniture — lamps, bins, hydrants, boxes, cones, barriers —, each a body asleep until struck.
 */

/** The partition: the main grid's cells 128 m a side, loaded within 384 m — the ground's tiles,
 *  the streets, the buildings, the trees —, and a grid for the landmarks — the towers, the bridge,
 *  the lookout, the lighthouse, the pier —, loaded from across the city. An actor names its grid by
 *  `runtimeGrid`. */
export const COASTAL_CITY_PARTITION: PartitionJobOptions = {
  partitionGrids: [
    { name: 'main', cellSize: 128, loadingRange: 384 },
    { name: 'landmarks', cellSize: 256, loadingRange: 3000 },
  ],
}

/** The HLOD: five levels, the simple form — the objects themselves, then four merged levels, each
 *  on cells twice the last's and loaded twice as far, on the main grid's doubled: the coarsest's
 *  cells two kilometres a side, loaded within six, so the whole city stands to the horizon from
 *  anywhere a camera flies. */
export const COASTAL_CITY_HLOD: HlodOptions = { levels: 5 }

/** Writes the city's models under `models/` and its world file, `city.t3dworld`, into
 *  `directory`, and its plan, `city-plan.json`, beside it. */
export async function writeCoastalCity(directory: string) {
  const layout = cityLayout()
  await writeCityModels(directory, layout)
  const towers = new Set(MODULES.filter(({ kind }) => kind === 'tower').map(({ name }) => name)),
    counts = new Map<string, number>()
  // Each actor named by its model and its rank among that model's.
  const actor = (
    model: string,
    [x, y, z]: readonly number[],
    angle: number,
    scale = 1,
    landmark = false,
  ) => {
    const rank = (counts.get(model) ?? 0) + 1
    counts.set(model, rank)
    return {
      id: `${model}-${String(rank).padStart(4, '0')}`,
      source: `models/${model}.gltf`,
      translation: [mm(x), mm(y), mm(z)],
      ...(angle ? { rotation: yaw(angle) } : {}),
      ...(scale !== 1 ? { scale: [mm(scale), mm(scale), mm(scale)] } : {}),
      ...(landmark ? { settings: { runtimeGrid: 'landmarks' } } : {}),
    }
  }
  const world = {
    format: 'trillion3d-world-1',
    actors: [
      // The ground in the far field: the one object the view's primed depth draws.
      { id: 'ground', source: 'models/ground.gltf', settings: { farField: true } },
      { id: 'streets', source: 'models/streets.gltf' },
      { id: 'bridge', source: 'models/bridge.gltf', settings: { runtimeGrid: 'landmarks' } },
      // The land and the sea round the city out to the horizon, in the far field too.
      { id: 'hinterland', source: 'models/hinterland.gltf', settings: { farField: true } },
      ...layout.plan.blocks
        .flatMap(({ buildings }) => buildings)
        .map(({ model, at: [x, z], base, yaw: angle }) =>
          actor(model, [x, base, z], angle, 1, towers.has(model)),
        ),
      ...layout.placed.map(({ model, at, yaw: angle, scale, landmark }) =>
        actor(model, at, angle, scale, landmark),
      ),
    ],
  }
  await writeFile(resolve(directory, 'city.t3dworld'), `${JSON.stringify(world, null, 1)}\n`)
  await writeFile(resolve(directory, '../city-plan.json'), `${JSON.stringify(layout.plan)}\n`)
}
