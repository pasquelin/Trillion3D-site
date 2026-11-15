import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  CITY_PLAN_FORMAT,
  DISTRICTS,
  groundAt,
  groundHeights,
  insideOutline,
  type Building,
  type CityPlan,
} from '../../../site/examples/chase/cityPlan.ts'
import { MAX_GRADE } from './coastal-city-ground.ts'
import { SceneGltf } from './gltf-scene.ts'
import { pairs } from './mesh.ts'
import { cityModels } from './coastal-city-meshes.ts'
import { BANDS, HORIZON, inland } from './coastal-city-hinterland.ts'
import { cityLayout, sightBlocked } from './coastal-city-plan.ts'

// The plan is worked out once, in memory: nothing is written.
const layout = cityLayout(),
  { plan } = layout,
  text = JSON.stringify(plan)

/** Whether every lane of `lanes` reaches every other: a forward and a backward search from one. */
function stronglyConnected(lanes: CityPlan['lanes'], skip = new Set<string>()) {
  const kept = lanes.filter(({ id }) => !skip.has(id)),
    back = new Map<string, string[]>(kept.map(({ id }) => [id, []]))
  for (const { id, next } of kept)
    for (const { lane } of next) if (back.has(lane)) back.get(lane)!.push(id)
  const ahead = new Map(kept.map(({ id, next }) => [id, next.map(({ lane }) => lane)]))
  const reach = (graph: Map<string, string[]>) => {
    const seen = new Set([kept[0].id]),
      stack = [kept[0].id]
    while (stack.length)
      for (const to of graph.get(stack.pop()!) ?? [])
        if (graph.has(to) && !seen.has(to)) {
          seen.add(to)
          stack.push(to)
        }
    return seen
  }
  return { forward: reach(ahead), backward: reach(back), count: kept.length }
}

/** The corners of a building's footprint. */
function corners({ at: [x, z], width, depth, yaw }: Building) {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)]
  return [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([u, v]): [number, number] => {
    const [lx, lz] = [(u * width) / 2, (v * depth) / 2]
    return [x + lx * c + lz * s, z - lx * s + lz * c]
  })
}

/** Whether two convex outlines, given as corners, overlap by more than a centimetre. */
function overlap(
  a: readonly (readonly [number, number])[],
  b: readonly (readonly [number, number])[],
) {
  for (const shape of [a, b])
    for (let k = 0; k < shape.length; k++) {
      const [p, q] = [shape[k], shape[(k + 1) % shape.length]],
        [nx, nz] = [q[1] - p[1], p[0] - q[0]],
        length = Math.sqrt(nx * nx + nz * nz)
      const project = (points: typeof a) => points.map(([x, z]) => (x * nx + z * nz) / length)
      const [pa, pb] = [project(a), project(b)]
      if (Math.min(...pa) >= Math.max(...pb) - 0.01 || Math.min(...pb) >= Math.max(...pa) - 0.01)
        return false
    }
  return true
}

test('the same seed gives the same plan, byte for byte', () => {
  assert.equal(JSON.stringify(cityLayout().plan), text)
  assert.equal(plan.formatVersion, CITY_PLAN_FORMAT)
})

test('the plan stays small enough to load at once', () => {
  assert.ok(text.length < 1_500_000, `${text.length} bytes`)
  assert.ok(plan.lanes.length > 500 && plan.blocks.length > 100, 'a city, not a hamlet')
})

test('every lane reaches every other lane', () => {
  const { forward, backward, count } = stronglyConnected(plan.lanes)
  assert.equal(forward.size, count, 'every lane reached from the first')
  assert.equal(backward.size, count, 'the first reached from every lane')
  const ids = new Set(plan.lanes.map(({ id }) => id))
  for (const lane of plan.lanes) {
    assert.ok(lane.next.length, `${lane.id} leads on`)
    for (const { lane: next } of lane.next) assert.ok(ids.has(next), `${lane.id} → ${next}`)
  }
})

test('no building stands on a road, a sidewalk or another building', () => {
  const carriageways = plan.roads.map(({ centreline, width }) => {
    const [x0, , z0] = centreline,
      [x1, , z1] = centreline.slice(-3),
      half = width / 2
    assert.ok(Math.abs(x1 - x0) < 1e-6 || Math.abs(z1 - z0) < 1e-6, 'roads run along the axes')
    const [ax, az, bx, bz] = [
      Math.min(x0, x1),
      Math.min(z0, z1),
      Math.max(x0, x1),
      Math.max(z0, z1),
    ]
    return pairs(
      Math.abs(x1 - x0) < 1e-6
        ? [ax - half, az, ax + half, az, ax + half, bz, ax - half, bz]
        : [ax, az - half, bx, az - half, bx, az + half, ax, az + half],
    )
  })
  const kerbs = plan.blocks.map(({ kerb }) => pairs(kerb))
  let buildings = 0
  for (const block of plan.blocks) {
    assert.ok(block.buildings.length === 0 || block.plot, `${block.id} builds on a plot`)
    const footprints = block.buildings.map(corners)
    // A plot is a rectangle within its kerb, a sidewalk's width in from every road.
    const plot = pairs(block.plot ?? []),
      [xs, zs] = [plot.map(([x]) => x), plot.map(([, z]) => z)]
    footprints.forEach((footprint, k) => {
      buildings++
      for (const [x, z] of footprint)
        assert.ok(
          x > Math.min(...xs) - 0.01 &&
            x < Math.max(...xs) + 0.01 &&
            z > Math.min(...zs) - 0.01 &&
            z < Math.max(...zs) + 0.01,
          `${block.id}'s building ${k} stays behind its sidewalk`,
        )
      for (const carriageway of carriageways)
        assert.ok(!overlap(footprint, carriageway), `${block.id}'s building ${k} is off the roads`)
      for (let other = k + 1; other < footprints.length; other++)
        assert.ok(
          !overlap(footprint, footprints[other]),
          `${block.id}: buildings ${k} and ${other}`,
        )
    })
  }
  assert.ok(buildings > 1000, `${buildings} buildings`)
  // The blocks, and so their sidewalks, never stand on a road nor on one another.
  kerbs.forEach((kerb, k) => {
    for (const carriageway of carriageways)
      assert.ok(!overlap(kerb, carriageway), `${plan.blocks[k].id} off the roads`)
    for (let other = k + 1; other < kerbs.length; other++)
      assert.ok(!overlap(kerb, kerbs[other]), `${plan.blocks[k].id} and ${plan.blocks[other].id}`)
  })
})

test('every district is there', () => {
  const present = new Set(plan.blocks.map(({ district }) => district))
  for (const district of DISTRICTS) assert.ok(present.has(district), district)
  assert.ok(
    plan.blocks.some(({ use }) => use === 'park') &&
      plan.blocks.some(({ use }) => use === 'promenade'),
  )
  assert.ok(
    plan.blocks.filter(
      ({ district, buildings }) =>
        district === 'downtown' && buildings.some(({ height }) => height > 70),
    ).length > 5,
    'towers downtown',
  )
})

test('the bridge alone links the mainland to the peninsula, over 400 to 600 m of water', () => {
  const bridges = plan.roads.filter(({ bridge }) => bridge)
  assert.equal(bridges.length, 1)
  const [bridge] = bridges,
    [mainland, peninsula] = ['mainland', 'peninsula'].map(
      (name) => plan.land.find((land) => land.name === name)!.outline,
    )
  const at = (id: string) => plan.intersections.find((one) => one.id === id)!.at
  assert.ok(
    insideOutline(mainland, at(bridge.from)[0], at(bridge.from)[2]),
    'it leaves the mainland',
  )
  assert.ok(
    insideOutline(peninsula, at(bridge.to)[0], at(bridge.to)[2]),
    'it lands on the peninsula',
  )
  // Over the water: the length of its centreline the sea lies under, a metre at a time.
  const [x0, , z0] = bridge.centreline,
    [x1, , z1] = bridge.centreline.slice(-3),
    length = Math.abs(x1 - x0) + Math.abs(z1 - z0)
  let wet = 0
  for (let s = 0.5; s < length; s++) {
    const [x, z] = [x0 + ((x1 - x0) * s) / length, z0 + ((z1 - z0) * s) / length]
    if (plan.water.some((outline) => insideOutline(outline, x, z))) wet++
  }
  assert.ok(wet >= 400 && wet <= 600, `${wet} m over the water`)
  // Without its lanes, the city falls in two.
  const skip = new Set(plan.lanes.filter(({ road }) => road === bridge.id).map(({ id }) => id))
  const { forward, count } = stronglyConnected(plan.lanes, skip)
  assert.ok(forward.size < count, 'the bridge is the only way across')
})

test('grades stay within the limit, and a few crests launch a car', () => {
  let steep = 0
  for (const road of plan.roads) {
    assert.ok(road.grade <= MAX_GRADE + 1e-3, `${road.id} climbs at ${road.grade}`)
    const points = road.centreline
    for (let k = 3; k < points.length; k += 3) {
      const run = Math.abs(points[k] - points[k - 3]) + Math.abs(points[k + 2] - points[k - 1]),
        rise = Math.abs(points[k + 1] - points[k - 2])
      if (run > 1)
        assert.ok(rise / run <= MAX_GRADE + 1e-3, `${road.id} at ${k / 3}: ${rise / run}`)
    }
    if (road.grade > 0.12) steep++
  }
  assert.ok(steep >= 10, `${steep} steep roads`)
  const crests = plan.intersections.filter(({ crest }) => crest)
  assert.ok(crests.length >= 3, `${crests.length} crests`)
  // A crest falls away along both roads of one line through it.
  const roads = new Map(plan.roads.map((road) => [road.id, road]))
  for (const crest of crests) {
    const falls = crest.roads.map((id) => {
      const { centreline, from } = roads.get(id)!,
        far = from === crest.id ? centreline.slice(-3) : centreline.slice(0, 3)
      return {
        along: Math.abs(far[0] - crest.at[0]) > Math.abs(far[2] - crest.at[2]),
        drop: crest.at[1] - far[1],
      }
    })
    assert.ok(
      [true, false].some(
        (along) => falls.filter((fall) => fall.along === along && fall.drop > 1).length === 2,
      ),
      `${crest.id} is a summit`,
    )
  }
})

test("the ground's grid holds every road where its lanes run", () => {
  const heights = groundHeights(plan.ground)
  assert.equal(heights.length, plan.ground.columns * plan.ground.rows)
  const bridge = new Set(plan.roads.filter(({ bridge }) => bridge).map(({ id }) => id))
  for (const lane of plan.lanes) {
    if (bridge.has(lane.road)) continue
    for (let k = 0; k < lane.polyline.length; k += 3) {
      const [x, y, z] = lane.polyline.slice(k, k + 3)
      assert.ok(
        Math.abs(groundAt(plan.ground, heights, x, z) - y) < 0.015,
        `${lane.id} at ${x}, ${z}`,
      )
    }
  }
  // The seabed lies under the sea, the land over it.
  assert.ok(groundAt(plan.ground, heights, 600, 900) < plan.seaLevel - 3)
  assert.ok(plan.intersections.every(({ at }) => at[1] > plan.seaLevel + 2))
})

test('the signals, the furniture and the starts are where the page will look for them', () => {
  const signalled = plan.intersections.filter(({ signalled }) => signalled)
  assert.ok(signalled.length > 30)
  for (const { id, heads, roads, phases } of signalled) {
    assert.equal(heads.length, roads.length, `${id}: a head per approach`)
    assert.deepEqual(
      phases.flatMap(({ roads: green }) => green).sort(),
      [...roads].sort(),
      `${id}'s phases`,
    )
  }
  const kinds = new Set<string>(plan.furniture.map(({ kind }) => kind))
  for (const kind of ['lamp', 'bin', 'hydrant', 'box', 'cone', 'barrier'])
    assert.ok(kinds.has(kind), kind)
  const lanes = new Set(plan.lanes.map(({ id }) => id))
  const { player, stations, patrols, checkpoints } = plan.spawns
  for (const spawn of [player, ...stations, ...patrols, ...checkpoints])
    assert.ok(lanes.has(spawn.lane), spawn.name)
  assert.equal(
    new Set(checkpoints.map(({ district }) => district)).size,
    DISTRICTS.length,
    'a checkpoint in each district',
  )
  // Each signal head hangs from a pole the scene cooks.
  const poles = layout.placed.filter(({ model }) => model.startsWith('signal-'))
  assert.equal(
    poles.length,
    signalled.reduce((sum, { heads }) => sum + heads.length, 0),
  )
})

test('the landmarks stand clear of the roads, and the views look at the city', () => {
  const names = plan.landmarks.map(({ name }) => name)
  for (const name of [
    'crown tower',
    'lookout',
    'fountain',
    'lighthouse',
    'pleasure pier',
    'suspension bridge',
  ])
    assert.ok(names.includes(name), name)
  const carriageways = plan.roads
    .filter(({ bridge }) => !bridge)
    .map(({ centreline, width }) => {
      const [x0, , z0] = centreline,
        [x1, , z1] = centreline.slice(-3),
        half = width / 2
      return [
        Math.min(x0, x1) - half,
        Math.min(z0, z1) - half,
        Math.max(x0, x1) + half,
        Math.max(z0, z1) + half,
      ]
    })
  for (const {
    name,
    at: [x, , z],
    width,
    depth,
    yaw,
  } of plan.landmarks) {
    if (name === 'suspension bridge') continue
    const footprint = corners({ model: name, at: [x, z], width, depth, yaw, base: 0, height: 0 })
    for (const [ax, az, bx, bz] of carriageways)
      assert.ok(
        !overlap(footprint, pairs([ax, az, bx, az, bx, bz, ax, bz])),
        `${name} is off the roads`,
      )
  }
  assert.ok(plan.views.length >= 5)
  const [min, max] = [plan.bounds.min, plan.bounds.max]
  for (const { name, eye, target } of plan.views) {
    assert.ok(
      eye[0] > min[0] && eye[0] < max[0] && eye[2] > min[1] && eye[2] < max[1],
      `${name}: inside`,
    )
    assert.ok(
      Math.abs(eye[0] - target[0]) + Math.abs(eye[2] - target[2]) > 50,
      `${name}: looks afar`,
    )
    assert.equal(sightBlocked(plan, eye, target), undefined, `${name}: nothing built across it`)
  }
})

test('the ground cooks into height fields, and every placed model is built', (t) => {
  const { many, single } = cityModels(layout, {}),
    triangles = (parts: readonly (readonly [{ indices: number[] }, number])[]) =>
      parts.reduce((sum, [mesh]) => sum + mesh.indices.length / 3, 0)
  // A tile is a height field when it is one primitive, one vertex on each point of a regular
  // lattice, two triangles a cell (the compiler's `physics_cook/height.rs`).
  const tilesOf = (model: string) => many.find(([name]) => name === model)![1],
    tiles = [...tilesOf('ground'), ...tilesOf('hinterland')]
  assert.equal(tilesOf('ground').length, 256)
  for (const [name, parts] of tiles) {
    assert.equal(parts.length, 1, name)
    const [[mesh]] = parts,
      xs = new Set(mesh.positions.filter((_, i) => i % 3 === 0)),
      zs = new Set(mesh.positions.filter((_, i) => i % 3 === 2))
    assert.equal(xs.size * zs.size, mesh.positions.length / 3, `${name}: one vertex a point`)
    assert.equal(mesh.indices.length / 3, 2 * (xs.size - 1) * (zs.size - 1), `${name}: two a cell`)
  }
  const sizes = new Map(single.map(({ name, build }) => [name, triangles(build(new SceneGltf()))]))
  const placed = [
    ...plan.blocks.flatMap(({ buildings }) => buildings.map(({ model }) => model)),
    ...layout.placed.map(({ model }) => model),
  ]
  for (const model of placed) assert.ok(sizes.has(model), `${model} is built`)
  const once = many.map(
    ([name, nodes]) => [name, nodes.reduce((sum, [, parts]) => sum + triangles(parts), 0)] as const,
  )
  const unique = [...once, ...sizes].reduce((sum, [, count]) => sum + count, 0),
    drawn =
      once.reduce((sum, [, count]) => sum + count, 0) +
      placed.reduce((sum, model) => sum + sizes.get(model)!, 0)
  const tally = (models: readonly string[]) =>
    [...new Set(models)]
      .map((model) => `${model} ${models.filter((one) => one === model).length}`)
      .join(', ')
  t.diagnostic(
    `models ${once.length + sizes.size}, actors ${placed.length + once.length}, plan ${Math.round(text.length / 1024)} KB`,
  )
  t.diagnostic(`placed: ${tally(placed)}`)
  t.diagnostic(
    `blocks ${plan.blocks.length}, intersections ${plan.intersections.length} ` +
      `(${plan.intersections.filter(({ signalled }) => signalled).length} signalled, ${plan.intersections.filter(({ crest }) => crest).length} crests), ` +
      `roads ${plan.roads.length}, lanes ${plan.lanes.length}, steepest ${Math.max(...plan.roads.map(({ grade }) => grade))}, ` +
      `furniture: ${tally(plan.furniture.map(({ kind }) => kind))}`,
  )
  t.diagnostic(`triangles ${unique} in the models, ${drawn} placed`)
  t.diagnostic([...once, ...sizes].map(([name, count]) => `${name} ${count}`).join(', '))
  for (const { name, eye, target } of plan.views)
    t.diagnostic(`view ${name}: ${eye.join(' ')} -> ${target.join(' ')}`)
  assert.ok(unique < 3_000_000, 'a scene the cook holds')
})

test('the land and the sea go on round the city to the horizon, with no edge to see', () => {
  const { far, ground } = layout,
    side = 2 * HORIZON
  // The tiles cover the far field round the square once.
  const area = far.tiles.reduce((sum, [, , tile]) => sum + tile * tile, 0)
  assert.equal(area, side * side - 2048 * 2048)
  for (const [x, z, tile] of far.tiles)
    assert.ok(Math.max(Math.abs(x + tile / 2), Math.abs(z + tile / 2)) > 1024, `${x},${z}`)
  // At the square's edge: the far land two metres over the city's, under the wall's three, the
  // seabed at the city's.
  for (let t = -1024; t <= 1024; t += 8)
    for (const [x, z] of [
      [-1024, t],
      [1024, t],
      [t, -1024],
      [t, 1024],
    ]) {
      const city = ground(x, z),
        edge = far.height(x, z)
      if (city > -5) assert.ok(edge >= city && edge <= city + 3, `${x},${z}: ${edge} by ${city}`)
      else assert.equal(edge, city, `${x},${z}: the seabed meets`)
    }
  // The bands meet: the finer one's samples on its outer edge lie on the coarser's lines.
  const { outer } = BANDS[0],
    coarse = BANDS[1].step
  for (let t = -outer; t < outer; t += coarse) {
    const middle = (far.height(outer, t) + far.height(outer, t + coarse)) / 2
    assert.ok(Math.abs(far.height(outer, t + coarse / 2) - middle) < 1e-9, `${outer},${t}`)
  }
  // Every coast turns under the sea before the far field's edge, deep there; no land lies under
  // the water's surface; mountains stand round the city.
  let top = 0
  for (let t = -HORIZON; t <= HORIZON; t += 64) {
    for (const [x, z] of [
      [-HORIZON, t],
      [HORIZON, t],
      [t, -HORIZON],
      [t, HORIZON],
    ])
      assert.ok(far.height(x, z) < -20, `${x},${z} under the sea`)
    for (let u = -HORIZON; u <= HORIZON; u += 256) {
      if (Math.max(Math.abs(t), Math.abs(u)) <= 1300) continue
      top = Math.max(top, far.height(t, u))
      if (inland(t, u) > 30) assert.ok(far.height(t, u) > 0.5, `${t},${u}: dry land`)
    }
  }
  assert.ok(top > 300, `mountains ${top} m high`)
})
