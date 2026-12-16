import type { EntryFrame } from '../i18n/entries.ts'
import { EDITOR_GUIDES } from './editorGuides.ts'

/** Guides: their words, prose in `html`, are each language's `written` text in `site/i18n/`. */
const GUIDE = { section: 'guides', kind: 'Guide' }

export const GUIDES: EntryFrame[] = [
  // Install, compile, draw: its commands are the same in every language, and
  // `node scripts/prove-install-page.ts` runs the English ones in a clean folder.
  {
    ...GUIDE,
    id: 'install',
  },
  // Compiling in the page: `prepareInBrowser` and `listNodesInBrowser`, cross-origin isolation, its
  // options, progress and cancelling, the cache hand-back, the errors.
  {
    ...GUIDE,
    id: 'compile-in-the-browser',
  },
  // Compiler input formats: the formats table, the source forms, glTF buffers and extensions,
  // `.t3dworld` world files, blends read as cutouts.
  {
    ...GUIDE,
    id: 'compiler-input-formats',
  },
  // Compiling from Node: `prepare`, `prepareMany`, `listNodes`, the CLI's arguments, batch, events,
  // cancellation, exit codes, reusing a compiled folder.
  {
    ...GUIDE,
    id: 'compiling-from-node',
  },
  // Entry points and TypeScript: the common, browser and Node branches, `trillion3d/module`,
  // `trillion3d/llm`, the TypeScript conditions.
  {
    ...GUIDE,
    id: 'entry-points-and-typescript',
  },
  // What a world waits for: `prepareEngine`, `world.loading` and `world.onLoading`, the
  // `loadingIndicator` option, the loading words (`LOADING_WORDS`, `setLoadingWords`).
  {
    ...GUIDE,
    id: 'loading',
  },
  // Engine modules: `world.modules` (`set`, `clear`, `state`, `list`, the editor's word), who wins,
  // and the files a host may leave out.
  {
    ...GUIDE,
    id: 'engine-modules',
  },
  // Quality presets (`world.quality.preset`, the groups' levels and bounds) and the hardware
  // benchmark module (`world.quality.benchmark`, `world.quality.hardware`).
  {
    ...GUIDE,
    id: 'quality-presets-and-benchmark',
  },
  // How a scene is built from the families: geometry, material, object, light, camera,
  // texture/loader, helper, buffer, constants; the API and naming rules.
  {
    ...GUIDE,
    id: 'scene-families',
  },
  // Scene hierarchy foundation: `createSceneRoot`, nodes, `attach`, clone and copy, the graph
  // classes, attributes and geometry.
  {
    ...GUIDE,
    id: 'scene-hierarchy-foundation',
  },
  // HLOD: the compile option `hlod`, both its forms, and the `hlod` and `wireframe` views.
  {
    ...GUIDE,
    id: 'hlod',
  },
  // How a mesh coarsens (`meshBuild`): frames, shape, trimming, the displacement bake, voxels far
  // away, assemblies (`allowAssemblies`).
  {
    ...GUIDE,
    id: 'mesh-build-options',
  },
  // Temporal anti-aliasing: the scene's level (compile option, page, live), who decides, each
  // material's share of history (`materials`, glTF `extras`), and the `taa-material-history` view.
  {
    ...GUIDE,
    id: 'temporal-antialiasing',
  },
  // Responsive anti-aliasing: the compile options `responsive` and `materials`, the glTF
  // material's `extras`, which one wins, and the `taa-responsive` view.
  {
    ...GUIDE,
    id: 'responsive-antialiasing',
  },
  // Shadow and light-grid overflows: `shadowPagedMapOverflowFlags` (and the option that silences it),
  // `tileLightPoolOverflowed`, and the capacities `shadowOnePassProjectionMaxLightsPerPixel` and
  // `lightGridMaxCulledLightsPerCell`.
  {
    ...GUIDE,
    id: 'shadow-overflows',
  },
  // Contact shadows: a light's `contactShadowLength` and the fields beside it, the view's
  // `contactShadows` and `contactShadowOverride…` options, and `indirectLightingIntensity`.
  {
    ...GUIDE,
    id: 'contact-shadows',
  },
  // The compute throttle of the shadow maps: `shadowDynamicResolutionLoadBudget` and
  // `shadowDynamicResolutionTimeBudgetMs`, the history weight and the two caps beside them.
  {
    ...GUIDE,
    id: 'shadow-compute-throttle',
  },
  // Canvas size and the cut's pixel error.
  {
    ...GUIDE,
    id: 'canvas-size-and-pixel-error',
  },
  // Software raster.
  {
    ...GUIDE,
    id: 'software-raster',
  },
  // The cut's settings.
  {
    ...GUIDE,
    id: 'cut-settings',
  },
  // Taking the cut over on the CPU: what entered and left, read with `world.openCpuSteps()`
  // (`adoptCutMs`), and its example.
  {
    ...GUIDE,
    id: 'cut-adoption',
  },
  // The streaming's requests kept between frames: the metrics `residencyRequestsWalked` and
  // `residencyUnitsWalked`, the CPU step `residencyQueueMs`, and its example.
  {
    ...GUIDE,
    id: 'streaming-requests',
  },
  // Partitioned worlds: the compile's cells and grids (`partitionScheme`, `partitionGrid`,
  // `partitionGrids`), object settings (`spatiallyLoaded`, `drawDistance`, `runtimeGrid`,
  // `hlodInclude`, `hlodInstance`), `await world.partition()` (streaming sources, shapes,
  // priorities, `grids`, `onCell`, `isStreamingComplete`) and the `worldStreaming` options.
  {
    ...GUIDE,
    id: 'partitioned-worlds',
  },
  // Depth pyramid and occlusion culling.
  {
    ...GUIDE,
    id: 'depth-pyramid-and-occlusion',
  },
  // Run-time tessellation.
  {
    ...GUIDE,
    id: 'tessellation',
  },
  // Baked light volume.
  {
    ...GUIDE,
    id: 'baked-light-volume',
  },
  // What to compile for global illumination: `distanceField`, mesh imprints, ray-tracing data,
  // `lightmapBake`.
  {
    ...GUIDE,
    id: 'compiled-lighting-data',
  },
  // World field.
  {
    ...GUIDE,
    id: 'world-field',
  },
  // Field sky occlusion of the sky light.
  {
    ...GUIDE,
    id: 'field-sky-occlusion',
  },
  // Surface atlas.
  {
    ...GUIDE,
    id: 'surface-atlas',
  },
  // Ambient occlusion.
  {
    ...GUIDE,
    id: 'ambient-occlusion',
  },
  // Ray-traced shadows (`rayTracedShadows…`, a light's `castRayTracedShadow`) and the ray-traced
  // ambient occlusion (`rayTracedAmbientOcclusion…`), their denoisers and what they need.
  {
    ...GUIDE,
    id: 'ray-traced-shadows-and-ao',
  },
  // The ray-traced sky light: the sky light's `castRayTracedShadow`, `samplesPerPixel`,
  // `transmission`, and the view's `rayTracedSkyLight…` settings.
  {
    ...GUIDE,
    id: 'ray-traced-sky-light',
  },
  // Ambient cubemap.
  {
    ...GUIDE,
    id: 'ambient-cubemap',
  },
  // Cube captures.
  {
    ...GUIDE,
    id: 'cube-capture',
  },
  // Planar reflections: `object.planarReflection(settings)` as a node,
  // `explorer.addPlanarReflection` and its fields, what is drawn and read, and `cutClipPlane`.
  {
    ...GUIDE,
    id: 'planar-reflections',
  },
  // Material pass settings.
  {
    ...GUIDE,
    id: 'shading-settings',
  },
  // Automatic exposure.
  {
    ...GUIDE,
    id: 'exposure',
  },
  // Render scale, dynamic resolution and frame rate.
  {
    ...GUIDE,
    id: 'render-scale-and-frame-rate',
  },
  // The effect chain.
  {
    ...GUIDE,
    id: 'effect-chain',
  },
  // Film effects.
  {
    ...GUIDE,
    id: 'film-effects',
  },
  // Colour grading.
  {
    ...GUIDE,
    id: 'colour-grading',
  },
  // Outline effect.
  {
    ...GUIDE,
    id: 'outline-effect',
  },
  // Marked depth and stencil, and post-process materials: `renderMarkedDepth`,
  // `markedDepthStencilValue` and its write mask, `world.markedDepth`, `material.postProcess`,
  // `sceneTexture`, `world.effects.blendables`, blendable locations and stencil test, the
  // post-process settings, and the hair strands' marked depth.
  {
    ...GUIDE,
    id: 'marked-depth-and-post-process-materials',
  },
  // Extra views and teardown.
  {
    ...GUIDE,
    id: 'extra-views',
  },
  // Texture filtering.
  {
    ...GUIDE,
    id: 'texture-filtering',
  },
  // Create a world.
  {
    ...GUIDE,
    id: 'world-creation-options',
  },
  // A headless world: `(await headless()).createWorld` for tests and tools.
  {
    ...GUIDE,
    id: 'headless-world',
  },
  // Models and placements: `scene.load`, several placements of one manifest, `model.destroy`,
  // swapping a model, each placement's own node state and switches, the open and join paths.
  {
    ...GUIDE,
    id: 'models-and-placements',
  },
  // The loop: `onFrame` and `beforeFrame`, `interactive: false` with `render()`, `invalidate`,
  // `maxFrameRate`, frame pacing, `metrics.frameVerdict` and `drawnBecause`, `gpuTimer`.
  {
    ...GUIDE,
    id: 'the-loop',
  },
  // The world's clock: `world.clock` (`time`, `paused`, `timeDilation`, `onChange`), each part's
  // own `timeScale`, `controls.realTime`, what holds while paused.
  {
    ...GUIDE,
    id: 'world-clock',
  },
  // Camera controllers.
  {
    ...GUIDE,
    id: 'camera-controllers',
  },
  // Physics: `createWorld(..., { physics })`, bodies (`mesh.physics`), shapes, matter, forces and
  // contact events, collision channels and responses, `world.physics.overlap`, exact
  // `world.raycast`, `gravity`, `fixedStep`, `step()`, `simulationRange`, budgets, and a compiled
  // model's collision (`model.collision`, `setNodeCollision`).
  {
    ...GUIDE,
    id: 'physics',
  },
  // The character and the avatar: the movement modes (walk, fall, swim, fly, crouch, jumps), every
  // setting of the body, `world.controls.input` and gamepads, `onJump` and `onLand`, the arm
  // camera, `possess` and `Avatar`, and the physics it needs.
  {
    ...GUIDE,
    id: 'character-and-avatar',
  },
  // Vehicles: `vehicle.car`, `vehicle.motorcycle`, `vehicle.tracked`, the wheels, the engine and
  // gearbox spec (`VEHICLE_SPECS`), suspension, steering, refusals, `drive(VehicleInput)` and
  // driving one as an avatar with a camera on its arm.
  {
    ...GUIDE,
    id: 'vehicles',
  },
  // Joints and soft bodies: `joint.*` (fixed, point, hinge, slider, distance, cone, swing-twist,
  // six-DOF, path, pulley, gear, rack and pinion), limits, springs, motors, breaking, and
  // `mesh.physics` cloth, rope and volume with pins, compliance, pressure, budgets and drawing.
  {
    ...GUIDE,
    id: 'joints-and-soft-bodies',
  },
  // Ragdolls: `model.ragdoll()` and `ragdoll.make`, the modes (`animated`, `active`, `limp`),
  // `hit`, `shot`, `fall`, `recover`, the reflexes and tuning, `aim`, `weapon`, `grab`,
  // `RAGDOLL_BEHAVIOURS` with `perform` and `show`, `ragdoll.check`, `RAGDOLL_SCHEMA`, and the
  // compile's fit (`ragdoll`, `--fit-ragdoll`, `refit`).
  {
    ...GUIDE,
    id: 'ragdolls',
  },
  // A camera's lens and post-process: `camera.projection`, `overscan`, `constrainAspectRatio`,
  // `fitAspect`, and `camera.postProcessSettings` with `postProcessBlendWeight`.
  {
    ...GUIDE,
    id: 'camera-lens-and-post-process',
  },
  // glTF export: `scene.exportGlb` and `scene.exportGltf`, what is written and the `skipped`
  // reasons.
  {
    ...GUIDE,
    id: 'gltf-export',
  },
  // Live material values.
  {
    ...GUIDE,
    id: 'live-material-values',
  },
  // Textures and float data: `texture.image`, `texture.canvas`, `texture.video`, `texture.data` in
  // bytes, `rgb16f`, `rgba16f`, `rgb32f` and `rgba32f`, `flipY`, the colour rule, `needsUpdate` and
  // `writeRows`, BC6H pools, `loader.texture` and `loader.data`, and a compiled scene's float maps.
  {
    ...GUIDE,
    id: 'textures-and-float-data',
  },
  // Geometry rewritten every frame.
  {
    ...GUIDE,
    id: 'geometry-rewritten-every-frame',
  },
  // Instanced meshes: `object.instanced` and `object.instances(model, { capacity })`.
  {
    ...GUIDE,
    id: 'instanced-meshes',
  },
  // Spline meshes: `object.splineMesh`, its points, fields, cost and refusals.
  {
    ...GUIDE,
    id: 'spline-meshes',
  },
  // Particles: emitters spawning with the world's frames.
  {
    ...GUIDE,
    id: 'particles',
  },
  // Sound: the listener, `object.sound`, attenuation, the clock and pause, occlusion, concurrency
  // and voices, audio volumes, costs.
  {
    ...GUIDE,
    id: 'sound-in-a-world',
  },
  // Sequence player and film camera: curves, tracks, the player, `camera.cine`.
  {
    ...GUIDE,
    id: 'sequence-player-and-film-camera',
  },
  // Terrain: `terrain.create(world, options)`, the grain and quad, writing heights, holes and
  // weights by region, painted layers and `blendLayers`, collision, levels of detail, streaming by
  // `loadingRange`, builds over frames and costs.
  {
    ...GUIDE,
    id: 'terrain-and-its-layers',
  },
  // Grass on a terrain: `terrain.grass`, varieties of `blades` the GPU sows, the blades' fields in
  // real units, thinning by distance, ground and near cover, tufts, the world's wind, blades laid
  // down by what passes, `grassUnder`, shadows, the foliage settings, `setVariety`.
  {
    ...GUIDE,
    id: 'grass-on-a-terrain',
  },
  // Guides: lines, points and helpers over the image.
  {
    ...GUIDE,
    id: 'guide-lines-and-helpers',
  },
  // Page materials.
  {
    ...GUIDE,
    id: 'page-materials',
  },
  // Material graph.
  {
    ...GUIDE,
    id: 'material-graph',
  },
  // Decals: `material.deferredDecal`, its graph domain and outputs, `blending` and `renderOrder`,
  // and the decals a host declares alone (`addDecal`, `setDecal`, `removeDecal`, `decals()`).
  {
    ...GUIDE,
    id: 'decals',
  },
  // Surfaces in one plane: which of two objects shows where their faces lie in one plane and overlap
  // (the one placed later, or the greater `renderOrder`), when it is decided and what is not.
  {
    ...GUIDE,
    id: 'surfaces-in-one-plane',
  },
  // Material closures: a surface graph's closure tree (`slab`, `horizontalMix`, `verticalLayer`,
  // `addClosures`, `weightClosure`, `closures`), `world.closures` (`closuresPerPixel`,
  // `closureCountFromMaterial`, `stochasticClosureLighting`), what a pixel keeps and the limits.
  {
    ...GUIDE,
    id: 'material-closures',
  },
  // Material parts, instances and parameter collections: `material.function` and `g.call`,
  // `material.instance` and its parameter overrides, `material.parameterCollection` and
  // `g.collectionParameter`, and what compiles and what does not.
  {
    ...GUIDE,
    id: 'material-parts-and-instances',
  },
  // Sky module.
  {
    ...GUIDE,
    id: 'sky-module',
  },
  // Sky backdrop and sky dome: `scene.sky = { backdrop: { map, intensity, rotation, visible } }`,
  // its picture and light, and a dome mesh wearing a sky material (`material.meshBasic({ sky: true
  // })`, the compile option and glTF `extras.sky`).
  {
    ...GUIDE,
    id: 'sky-backdrop',
  },
  // Height fog part.
  {
    ...GUIDE,
    id: 'height-fog-part',
  },
  // Atmosphere part.
  {
    ...GUIDE,
    id: 'atmosphere-part',
  },
  // Clouds part.
  {
    ...GUIDE,
    id: 'clouds-part',
  },
  // Declared lights.
  {
    ...GUIDE,
    id: 'declared-lights',
  },
  // Simple lights.
  {
    ...GUIDE,
    id: 'simple-lights',
  },
  // Rectangle lights' pictures.
  {
    ...GUIDE,
    id: 'rectangle-light-pictures',
  },
  // Light patterns.
  {
    ...GUIDE,
    id: 'light-patterns',
  },
  // A lamp's range is authored, and no frame shortens it.
  {
    ...GUIDE,
    id: 'light-range',
  },
  // The light shape visualization: `visualizeLightShape` and the opacity and fade settings of
  // `world.lightShape`.
  {
    ...GUIDE,
    id: 'light-shapes',
  },
  // Every mesh casts a shadow unless it says castShadow = false.
  {
    ...GUIDE,
    id: 'mesh-cast-shadow',
  },
  // One primitive out of the shadow maps: castsShadowMaps = false.
  {
    ...GUIDE,
    id: 'cast-shadow-maps-per-primitive',
  },
  // A sun's shadow distance and its far casters.
  {
    ...GUIDE,
    id: 'sun-shadow-distance',
  },
  // Classic shadow maps' depth atlas.
  {
    ...GUIDE,
    id: 'classic-shadow-map-atlas',
  },
  // Clipmap statistics.
  {
    ...GUIDE,
    id: 'clipmap-statistics',
  },
  // Clusters table.
  {
    ...GUIDE,
    id: 'clusters-table',
  },
  // A see-through surface casts no shadow.
  {
    ...GUIDE,
    id: 'see-through-surface-shadow',
  },
  // A see-through surface reads the sun's shadow, with one sample.
  {
    ...GUIDE,
    id: 'see-through-surface-sun-shadow',
  },
  // Per-object translucent shadows: `translucentObjectShadows`, `castTranslucentShadows`,
  // `castVolumetricTranslucentShadow`, the material's density and offset fields and the self
  // shadow.
  {
    ...GUIDE,
    id: 'translucent-object-shadows',
  },
  // A light that follows the exposure.
  {
    ...GUIDE,
    id: 'light-follows-exposure',
  },
  // A light that is left out at a distance.
  {
    ...GUIDE,
    id: 'light-distance-culling',
  },
  // Light groups.
  {
    ...GUIDE,
    id: 'light-groups',
  },
  // A see-through surface lit from the translucent light volume.
  {
    ...GUIDE,
    id: 'translucent-light-volume',
  },
  // Translucency global illumination volume.
  {
    ...GUIDE,
    id: 'translucency-global-illumination-volume',
  },
  // Thin water.
  {
    ...GUIDE,
    id: 'thin-water',
  },
  // Water and buoyancy: `world.physics.water` (level, waves, density, drags, current),
  // `world.physics.waterSurface`, `mesh.waves` for a drawn sea, how bodies and the character float
  // and swim, and where the water's body, camera and material guides take over.
  {
    ...GUIDE,
    id: 'water-and-buoyancy',
  },
  // Density volumes: voxel grids and the volumetric shadow map.
  {
    ...GUIDE,
    id: 'density-volumes',
  },
  // The scattering of the light under a surface (subsurface profile).
  {
    ...GUIDE,
    id: 'subsurface-profile',
  },
  // The pass of the image a see-through surface is drawn in.
  {
    ...GUIDE,
    id: 'see-through-surface-pass',
  },
  // Sorted translucency: `world.orderIndependentTranslucency` (`oitSortedPixels`, the samples kept
  // a pixel, the spill, the buffers, the debug view) and the translucent layers' resolution,
  // `world.separateTranslucency` (`translucencyScreenPercentage`, its basis and upsample mode).
  {
    ...GUIDE,
    id: 'sorted-translucency',
  },
  // A lamp's source radius and its housing.
  {
    ...GUIDE,
    id: 'light-source-radius',
  },
  // A lamp's cone, fall-off and share of light.
  {
    ...GUIDE,
    id: 'spot-light-cone',
  },
  // Lights imported from the source file.
  {
    ...GUIDE,
    id: 'imported-lights',
  },
  // Memory budgets.
  {
    ...GUIDE,
    id: 'memory-budgets',
  },
  // Out of memory is absorbed.
  {
    ...GUIDE,
    id: 'out-of-memory',
  },
  // Captures and image checks.
  {
    ...GUIDE,
    id: 'captures-and-image-checks',
  },
  // Frame diagnostics: `diagnostic.mode` views, `diagnostic.why` and `diagnostic.time`, frame
  // verdicts, frames held empty (`HELD_EMPTY_VERDICTS`, `DEVICE_ANSWERS`), the stats panel,
  // `wireframe` and `meshEdges`, `freeze` and `xray`.
  {
    ...GUIDE,
    id: 'frame-diagnostics',
  },
  // The reference image: the world option `reference`, `world.reference`, its capture, its costs
  // and refusals, and its example.
  {
    ...GUIDE,
    id: 'reference-capture',
  },
  // GPU deformation.
  {
    ...GUIDE,
    id: 'gpu-deformation',
  },
  // The animation graph: mixers and clip actions, fades and cross-fades, layers and bone masks,
  // montages, clip events and sync markers, root motion, `animation.graph` (states, blend grids,
  // transitions, parameters) and the animation banks of instanced crowds.
  {
    ...GUIDE,
    id: 'animation-graph',
  },
  // Sampled lighting: guide filter.
  {
    ...GUIDE,
    id: 'sampled-lighting-guide-filter',
  },
  // Hair strands: coverage mapping.
  {
    ...GUIDE,
    id: 'hair-strands-coverage-mapping',
  },
  // Path tracer and its denoiser.
  {
    ...GUIDE,
    id: 'path-tracer-and-its-denoiser',
  },
  // Density volumes: preshading and level of detail.
  {
    ...GUIDE,
    id: 'density-volumes-preshading',
  },
  // Hair strands: compute raster.
  {
    ...GUIDE,
    id: 'hair-strands-compute-raster',
  },
  // Hair strands: velocity.
  {
    ...GUIDE,
    id: 'hair-strands-velocity',
  },
  // Hair strands: curve raster.
  {
    ...GUIDE,
    id: 'hair-strands-curve-raster',
  },
  // Hair strands: forward raster.
  {
    ...GUIDE,
    id: 'hair-strands-forward-raster',
  },
  // Hair strands: G-buffer write.
  {
    ...GUIDE,
    id: 'hair-strands-g-buffer-write',
  },
  // Surface atlas: debug views.
  {
    ...GUIDE,
    id: 'surface-atlas-debug-views',
  },
  // Reflections that read the probe cache.
  {
    ...GUIDE,
    id: 'reflections-that-read-the-probe-cache',
  },
  // Near occlusion through the scene's triangles.
  {
    ...GUIDE,
    id: 'near-occlusion-triangles',
  },
  // Resampled gather of the indirect light.
  {
    ...GUIDE,
    id: 'resampled-gather-of-the-indirect-light',
  },
  // Sampled lighting: debug views.
  {
    ...GUIDE,
    id: 'sampled-lighting-debug-views',
  },
  // Hair strands: debug views.
  {
    ...GUIDE,
    id: 'hair-strands-debug-views',
  },
  {
    ...GUIDE,
    id: 'three-migration',
  },
  // Agent tools and schemas: `trillion3d/llm` (`getTrillion3dTools`, `toMcpTool`, `toOpenAiTool`,
  // `toAnthropicTool`, `toGeminiTool`, `TRILLION3D_SYSTEM_PROMPT`), the `*_SCHEMA` exports,
  // `MATERIAL_READS`, `WORLD_OPTION_PLACES`, and `fields()` by name.
  {
    ...GUIDE,
    id: 'agent-tools-and-schemas',
  },
  {
    ...GUIDE,
    id: 'measurement-entry',
  },
  {
    ...GUIDE,
    id: 'createWorldJob',
    example: `const job = createJob('city-world', async ({ signal }) => {
  const world = createWorld('viewer', { signal });
  await world.scene.load('/cache/city/manifest.json', { signal });
  return world;
});
job.subscribe(() => console.log(job.getSnapshot().progress));
const world = await job.promise;`,
  },
  ...EDITOR_GUIDES,
]
