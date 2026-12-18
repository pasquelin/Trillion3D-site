/** Every code an engine `EngineError` may carry, by family: the words a page may test, as the
 *  pinned engine's `packages/sdk-core/src/contracts/errorCodes.ts` lists them, in its order. */
export const ENGINE_ERROR_CODES: readonly (readonly string[])[] = [
  [
    'CANVAS_NOT_FOUND',
    'CANVAS_DOCUMENT_UNAVAILABLE',
    'CANVAS_WINDOW_UNAVAILABLE',
    'INVALID_CANVAS',
  ],
  ['INVALID_CANVAS_LAYOUT', 'INVALID_VIEWPORT', 'INVALID_PIXEL_RATIO'],
  ['WEBGPU_UNAVAILABLE'],
  ['RESOURCE_HTTP_ERROR', 'RESOURCE_BLOCKED_BY_POLICY', 'INVALID_JSON_RESPONSE'],
  ['INVALID_POINTER', 'CACHE_NOT_READY', 'SCOPE_MISMATCH'],
  ['INVALID_CACHE', 'UNSUPPORTED_FORMAT', 'STALE_CACHE', 'UNSUPPORTED_MODEL_FORMAT'],
  ['INVALID_SCENE_TABLES', 'UNSUPPORTED_SCENE_TABLES', 'PREPARED_SCENE_MISMATCH'],
  ['PAGE_BUDGET', 'PAGE_TASK_FAILED', 'PAGE_STREAM_FAILED'],
  [
    'INVALID_SCENE_LIGHT',
    'DUPLICATE_SCENE_LIGHT',
    'UNKNOWN_SCENE_LIGHT',
    'SCENE_LIGHTS_UNAVAILABLE',
  ],
  ['INVALID_SCENE_ENVIRONMENT'],
  ['INVALID_SCENE_FOG_VOLUME', 'DUPLICATE_SCENE_FOG_VOLUME', 'UNKNOWN_SCENE_FOG_VOLUME'],
  ['INVALID_SCENE_DECAL', 'DUPLICATE_SCENE_DECAL', 'UNKNOWN_SCENE_DECAL'],
  [
    'INVALID_SCENE_DENSITY_VOLUME',
    'DUPLICATE_SCENE_DENSITY_VOLUME',
    'UNKNOWN_SCENE_DENSITY_VOLUME',
  ],
  ['INVALID_SCENE_FOG_SPHERE', 'DUPLICATE_SCENE_FOG_SPHERE', 'UNKNOWN_SCENE_FOG_SPHERE'],
  [
    'INVALID_SCENE_PLANAR_REFLECTION',
    'DUPLICATE_SCENE_PLANAR_REFLECTION',
    'UNKNOWN_SCENE_PLANAR_REFLECTION',
  ],
  ['INVALID_SCENE_CUBE_CAPTURE', 'DUPLICATE_SCENE_CUBE_CAPTURE', 'UNKNOWN_SCENE_CUBE_CAPTURE'],
  ['INVALID_MATERIAL', 'UNKNOWN_MATERIAL', 'MATERIAL_CLASS_CHANGE', 'MATERIAL_TEXTURE_SHARED'],
  ['MATERIAL_CEILING'],
  ['TEXTURE_BUDGET'],
  ['UNKNOWN_IMAGE', 'INVALID_IMAGE'],
  ['INVALID_TRANSFORM', 'NON_FINITE_TRANSFORM', 'SINGULAR_PARENT_TRANSFORM', 'TRANSFORM_CYCLE'],
  [
    'UNKNOWN_SCENE_NODE',
    'UNKNOWN_TRANSFORM_NODE',
    'STALE_SCENE_NODE',
    'INVALID_SCENE_NODE_ID',
    'DUPLICATE_SCENE_NODE_ID',
    'INVALID_SCENE_NODE_VISIBILITY',
  ],
  ['SCENE_ROOT_PARENT', 'SCENE_ROOT_DESTROY', 'SCENE_ROOT_MISMATCH', 'SCENE_COPY_OVERLAP'],
  ['UNSUPPORTED_SCENE_UPDATE', 'BATCHED_WORLD_VIEW'],
  ['RAYCAST_NO_VIEW', 'INVALID_RAYCAST_REACH', 'INVALID_RAYCAST'],
  ['INVALID_TRANSFORM_HANDLES'],
  ['INVALID_INSTANCES'],
  ['MODEL_SURFACE', 'SURFACE_FORMAT', 'INVALID_OVERLAP'],
  ['INVALID_CAPTURE'],
  ['INVALID_TERRAIN', 'TERRAIN_GRAIN', 'INVALID_GRASS'],
  ['VERTICES_NOT_LOADED'],
  ['WEBGPU_LOST'],
  ['HEADLESS_WORLD'],
  ['WORLD_DISPOSED'],
  ['SESSION_OPEN_FAILED'],
  ['FAMILY_LOAD_FAILED'],
  ['MEMORY_REFUSED'],
  ['UNSUPPORTED_SCENE_FORMAT', 'SCENE_NOT_SAVABLE'],
  ['PHYSICS_BUDGET', 'PHYSICS_NESTED', 'PHYSICS_FAILED', 'PHYSICS_DIVERGED'],
  ['PHYSICS_FORMAT', 'PHYSICS_OFF'],
  ['NO_VEHICLE', 'NO_AVATAR', 'INVALID_AVATAR'],
  ['GUIDE_CEILING'],
  [
    'REFERENCE_SHADOWS_REDUCED',
    'REFERENCE_NOT_HELD',
    'REFERENCE_SAMPLE_NOT_DRAWN',
    'REFERENCE_CANVAS_RESIZED',
    'REFERENCE_CAPTURE_BUSY',
    'REFERENCE_TOO_LARGE',
    'REFERENCE_PLANAR_MIRROR',
    'REFERENCE_SETTINGS_CHANGED',
    'INVALID_REFERENCE',
    'CAPTURE_SIZE',
  ],
  ['INVALID_MODULE_OPTION', 'MODULE_MISSING', 'MODULE_OFF'],
  ['INVALID_FIXED_TIME_STEP', 'SEQUENCES_NOT_FIXED'],
  ['INVALID_SEQUENCE'],
  ['PARTICLE_BURST'],
  // Thrown by the engine, with codes of their own.
  ['INVALID_VIEW'],
  [
    'COLLISION_CHANNEL',
    'COLLISION_RESPONSE',
    'COLLISION_PROFILE',
    'COLLISION_ENABLED',
    'OVERLAP_MODE',
  ],
  ['PHYSICS_FILTERS'],
  ['INTERNAL'],
  [
    'CANCELLED',
    'COMPILER_EXECUTABLE_MISSING',
    'COMPILER_EXECUTABLE_NOT_EXECUTABLE',
    'COMPILER_PLATFORM_UNSUPPORTED',
    'COMPILER_EXIT',
    'COMPILER_NO_POINTER',
    'COMPILER_LINE_LIMIT',
    'COMPILER_NOT_READY',
    'COMPILER_MEMORY',
    'INVALID_OPTIONS',
  ],
]

/**
 * What each family of `ENGINE_ERROR_CODES` means, by its first code, and what a code of it means
 * where it says more than its family, by its own: printed under `EngineError` by the API reference
 * (`docs.ts`).
 */
export const ENGINE_ERROR_MEANINGS: Readonly<Record<string, string>> = {
  CANVAS_NOT_FOUND: 'The world has no canvas to draw into: none found, or no page around it.',
  INVALID_CANVAS_LAYOUT: 'The canvas has no usable size or pixel ratio.',
  WEBGPU_UNAVAILABLE:
    'The browser grants no WebGPU adapter or device: the engine draws with WebGPU only, so it cannot draw here.',
  RESOURCE_HTTP_ERROR:
    'A file could not be fetched — asked again first when the failure may pass — or was not what it should be.',
  RESOURCE_BLOCKED_BY_POLICY:
    "The page's Content-Security-Policy refuses an address the engine needs, or the code it runs: the message names the directive to edit, or says to serve the engine from an origin the policy allows.",
  INVALID_POINTER: "The compiled model's pointer is broken, unfinished, or of another scope.",
  INVALID_CACHE:
    'The compiled model is damaged, too old, too new or of a format not read yet: compile it again.',
  INVALID_SCENE_TABLES:
    "The model's scene tables are missing, of another version, or do not lay out the scene it draws.",
  PAGE_BUDGET:
    'The pages the view needs do not fit the memory budget, or a page failed: its task was refused (`PAGE_TASK_FAILED`), or its read gave up after its tries (`PAGE_STREAM_FAILED`).',
  INVALID_SCENE_LIGHT: 'A light is malformed, doubled, unknown, or has nowhere to go.',
  INVALID_MATERIAL:
    'A material change is unknown, out of range, would move it to a draw class an engine lays out when the scene opens, or would tile a map it shares.',
  MATERIAL_CEILING:
    'A page would create more materials than `RUNTIME_MATERIAL_CEILING` in one session; nothing was created.',
  TEXTURE_BUDGET:
    'A texture added after the scene opened would take the texture pool past `texturePoolBytes` or past the layers the device holds; nothing was added.',
  UNKNOWN_IMAGE:
    'A call names an index that is not the `image` of any `texturePreviews` entry in the model manifest (`UNKNOWN_IMAGE`), or `setImage` is given a picture with no pixels (`INVALID_IMAGE`); nothing was changed.',
  INVALID_SCENE_ENVIRONMENT: "The scene's exposure or surroundings are not valid numbers.",
  INVALID_SCENE_FOG_VOLUME: 'A fog volume is malformed, doubled or unknown.',
  INVALID_SCENE_DECAL:
    'A decal is malformed, doubled or unknown: `details` names the field that is not what it expects.',
  INVALID_SCENE_DENSITY_VOLUME: 'A density volume is malformed, doubled or unknown.',
  INVALID_SCENE_FOG_SPHERE: 'A fog sphere is malformed, doubled or unknown.',
  INVALID_SCENE_PLANAR_REFLECTION: 'A planar reflection is malformed, doubled or unknown.',
  INVALID_SCENE_CUBE_CAPTURE: 'A cube capture is malformed, doubled or unknown.',
  INVALID_TRANSFORM:
    "A node's placement is not a usable matrix, or a node would be its own ancestor.",
  UNKNOWN_SCENE_NODE:
    'A scene node is unknown, gone, badly named, or given a visibility that is not yes or no.',
  SCENE_ROOT_PARENT:
    'Something the scene root forbids: a parent for it, destroying it, mixing two roots, copying a node into itself.',
  UNSUPPORTED_SCENE_UPDATE: 'The session cannot make that change to the scene in place.',
  RAYCAST_NO_VIEW:
    'A picture point was asked of a canvas with no size: there is no picture to aim through. A raycast `reach`, `lineThreshold` or `linePixels` below 0 or not a number is refused too (`INVALID_RAYCAST_REACH`).',
  INVALID_RAYCAST:
    'A ray of `world.raycastNow` was refused: an origin that is not finite, a direction of no finite length above 0, or `objects` or `skip` that is not a list.',
  INVALID_TRANSFORM_HANDLES:
    'A transform control option is out of range: a size or share not above 0 or past its bound, an opacity not in (0, 1], a pixel distance below 0 or not finite, or a flag that is not `true` or `false`; `details` names the option.',
  INVALID_INSTANCES:
    'A write of instance placements was refused: a capacity or count that is not a whole number within the capacity, matrices that are not sixteen numbers each, a run outside the placements, or a model that cannot be drawn at many placements; nothing was written.',
  MODEL_SURFACE:
    "A model's surface could not be read (`model.surface()`): the model was compiled with no physics cook or before its cook held a surface, or every placement of it was destroyed before the read ended (`MODEL_SURFACE`); or a tile's surface file is cut short, of another version or damaged: compile the model again (`SURFACE_FORMAT`).",
  INVALID_OVERLAP:
    'A box of `world.overlapNow` was refused: a centre that is not finite, half extents that are not finite numbers of 0 or more, a rotation that is not finite or of no length, or `objects` or `skip` that is not a list.',
  INVALID_CAPTURE:
    'A capture was refused: a width or a height that is not a whole number of pixels from 1, a side wider than the widest texture the device makes, an image larger than the buffer it reads back through, or, for `capture.model`, a direction that is not finite or of no length, or a model with no box to frame.',
  INVALID_TERRAIN:
    'A terrain was made or written with what it does not take: a shape, a loading range, a layer, a region outside it or values of another length (`INVALID_TERRAIN`), or a component grain other than 16, 32, 64, 128 or 256 quads, which it never resamples (`TERRAIN_GRAIN`).',
  INVALID_GRASS:
    "A terrain's grass (`terrain.grass`) was refused: a layer the terrain does not paint, a variety with no compiled model, a field out of its range or of another kind, or a terrain that does not stand in a world.",
  VERTICES_NOT_LOADED:
    "A loaded model's vertices were read before `await geometry.loadVertices()`: a session reads them on first need, never up front.",
  WEBGPU_LOST:
    'WebGPU lost its device, or an error on it left a state nothing can draw from: thrown by `render`, `flush` and the reads that need the device, named by the `gpu-device-lost` diagnostic, and on `world.diagnostic.error` when a session could not open for it.',
  HEADLESS_WORLD:
    'A world made by `headless()` holds no device and draws nothing, so a read of its session or physics, such as a query or an exact raycast, is refused.',
  WORLD_DISPOSED:
    "The world was disposed before a read that holds its session ended — a capture (`capture.buffer`, `capture.surface`, `capture.model`) or `diagnostic.presentationColor`: nothing was read. A session the world replaces meanwhile (a lost device, a page hidden long) is read again from the next one, never refused; a camera path (`pose.runPath`) ends with `outcome` `'world-disposed'` instead.",
  SESSION_OPEN_FAILED:
    "The world's session could not open, for a reason with no code of its own (`world.diagnostic.error`): the error thrown is in `details.cause`.",
  FAMILY_LOAD_FAILED:
    'An optional family of the engine (physics, particles, transmission, deformation, effects, guides, diagnostics, measurement, world stream, impostors, page decoder, WebGPU renderer) did not load, its import tried again first (`T3D-E090`): `details.family` names it, on `world.diagnostic.error`. The frames that draw with it wait, and it is asked again on the next use.',
  MEMORY_REFUSED:
    'The browser refused the engine the memory it asked for (a compiler or kernel WebAssembly memory, or an allocation of the compiler): nothing was kept, and the next caller asks again.',
  UNSUPPORTED_SCENE_FORMAT:
    'A saved scene is of another format or version, or holds what a saved scene cannot store.',
  PHYSICS_BUDGET:
    "The physics was asked past one of its envelopes (`world.budget.physics`: bodies, decorative bodies, memory, body pairs and contacts per step), or a dynamic body was not a direct child of the scene (`PHYSICS_NESTED`), or the physics module failed or refused a body's shape (`PHYSICS_FAILED`), or a body's pose or vertices went non-finite and it left the simulation (`PHYSICS_DIVERGED`): on `world.physics.error`.",
  PHYSICS_FORMAT:
    "A compiled model's cooked physics (`physics.json`) is of another format, or was cooked by another Jolt than the engine's (`PHYSICS_FORMAT`): compile it again. An exact raycast was asked with the physics off (`PHYSICS_OFF`).",
  NO_VEHICLE:
    "`world.controls.kind` was set to `'vehicle'` while `world.controls.vehicle` is `null`, or to `'avatar'` with no avatar in hand (`NO_AVATAR`): there is nothing to drive. `possess` refuses what it cannot take with `INVALID_AVATAR`.",
  GUIDE_CEILING:
    'A `world.guides` call would hold more vertices than `GUIDE_VERTEX_CEILING`; nothing of it was added.',
  REFERENCE_SHADOWS_REDUCED:
    'The reference image was refused, and its code names why: the shadows draw coarser than asked (`REFERENCE_SHADOWS_REDUCED`), the view did not hold its image (`REFERENCE_NOT_HELD`), a sample was not drawn, the canvas resized, another capture ran, the device cannot hold the mean, a planar mirror is in view, or an option or the capture size is not usable.',
  REFERENCE_SETTINGS_CHANGED:
    'The reference image was refused because the view would draw its samples with the temporal antialiasing on or a render scale other than 1, which the mean of the samples must not carry: `details.setting` names which.',
  INVALID_MODULE_OPTION:
    'A module was set to what it does not take: `true`, `false` or an object of its parts (`INVALID_MODULE_OPTION`). A module needs another that is not registered (`MODULE_MISSING`). A call needs a module (or a part of one) that is switched off, or of a world disposed (`MODULE_OFF`): `details.module` names it, and the message says how to switch it on.',
  INVALID_FIXED_TIME_STEP:
    '`fixedTimeStep` is not a finite number of milliseconds above zero: a world on it would never live a frame, or live it backwards.',
  SEQUENCES_NOT_FIXED:
    'The image sequences were asked to restart (`world.diagnostic.restartSequences`) in a world on the wall clock: they restart only in a world on a fixed time step (`fixedTimeStep`), where two runs draw the same image at the same frame.',
  INVALID_SEQUENCE:
    'A sequence or a curve is one the engine cannot play, and the message names what is wrong: missing settings, tracks, keys, root, voice, mixer or camera, an end before its start, a `playRate` not above 0, a `loopCount` below −1, a number that is not finite, a name that is none of the kinds, properties or completions it takes, or a value a track cannot hold.',
  PARTICLE_BURST:
    'A particle burst asked for a count that is not a whole number of 0 or more; nothing was spawned.',
  INVALID_VIEW:
    'A view was added with both `canvas` and `viewport`, or with neither (`world.addView`): it takes one of them.',
  COLLISION_CHANNEL:
    "A body's collision (`CollisionOptions`) names a channel, a response, a profile or an enabled state (`off`, `queries`, `simulation`, `both`) that does not exist; or an overlap asked a mode other than `multi`, `any` or `stopping` (`OVERLAP_MODE`).",
  PHYSICS_FILTERS:
    'A body would make the physics hold more kinds of collision than it can; it was refused.',
  INTERNAL:
    "A part of the engine another needs was not loaded (the view renderer): the fault is the engine's, not the page's.",
  CANCELLED: 'The compile was cancelled through its signal.',
  COMPILER_EXECUTABLE_MISSING: 'The compiler module is not served at the address asked.',
  COMPILER_EXECUTABLE_NOT_EXECUTABLE: 'The compiler module was fetched but cannot be instantiated.',
  COMPILER_PLATFORM_UNSUPPORTED:
    'This browser has no `Atomics.waitAsync`, which the compiler needs.',
  COMPILER_EXIT: 'The compiler ended with an error: the message carries what it told.',
  COMPILER_NO_POINTER: "The compiler's output pointer is not in the cache.",
  COMPILER_LINE_LIMIT:
    'The compiler printed a line longer than its protocol allows (4 MiB), so the run was stopped: a fault of the compiler.',
  COMPILER_NOT_READY:
    'The compiler answered a job with a result that is not ready and names no error: the events of the run tell what went wrong.',
  COMPILER_MEMORY:
    'The compile spent the memory `ramBudgetMb` gives the compiler, and the job stopped: give it a larger budget, or a smaller job.',
  INVALID_OPTIONS: 'The main file is not among the files, or the compiler refused the options.',
}
