# Example assets: provenance and credits

Every scene under this folder is compiled by the repository's native compiler from the sources
beside it (`scripts/docs/examples-assets.ts`). Every example built from primitives alone is now
written in code, with `geometry.*`, directly in its `site/examples/*.html` page: it compiles
nothing here and owns no folder under this directory.

The models under `models/` are kept as imported — mesh, textures and, when the author ships one,
the licence file — and never edited. An OBJ model enters a scene as a copy whose `v` lines alone
are scaled to metres and moved into place (`scripts/docs/examples/obj.ts`, `placeObj`), beside an
original setting written as boxes; a glTF model enters as-is, the setting appended to a copy of
its scene file as one more node (`scripts/docs/examples/gltf.ts`, `appendSurfacesGltf`). A
model's file a scene serves unchanged is kept once, here: it is placed in the scene's `source/`,
ignored by git, before a cook or a build reads it (`scripts/docs/examples/library.ts`,
`LIBRARY_FILES`), so the scene's addresses stay the same.

| Model | Folder | Author | Source and licence | Used by |
| --- | --- | --- | --- | --- |
| Marble Bust 01 | `models/marble-bust/` | Rico Cilliers | [Poly Haven](https://polyhaven.com/a/marble_bust_01), CC0, 1k textures | `bust`; `kept-triangles` (four copies on pedestals, each mesh keeping a smaller share of its triangles at its finest level, `kept-triangles.ts`) |
| Street lamp | `models/lantern/` | W. Sitters | [Elements-3D](https://github.com/pasquelin/Elements-3D), CC BY 3.0 or GPL v2+ | `street-corner` (scale 0.033) |
| Crate | `models/crate/` | W. Sitters | [Elements-3D](https://github.com/pasquelin/Elements-3D), CC BY 3.0 or GPL v2+ | `crates` (scale 0.01, three copies) |
| Hero, the robot of Trillion3D | `models/hero/` | Alban Pasquelin | Modelled for Trillion3D, its editor and AI Desktop Studio; PolyForm Noncommercial 1.0.0, as this site. The 60,000-triangle model, its container written as `.gltf` and `.bin`, unchanged otherwise | `hero` (every example's character) |

Poly Haven publishes its models under [CC0](https://creativecommons.org/publicdomain/zero/1.0/):
no attribution is required, and the example pages credit the author anyway. W. Sitters' models
come from the asset bank Elements-3D, which redistributes them under their authors' own licences;
they are dual-licensed and this repository uses them under
[CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), whose text ships in each folder as
`CC_attribution_licence.txt`, with the author's `Readme.txt`; each example page that shows one of
them credits the author. Nothing else of that bank was taken: the items without a documented
source, and its `imagerie/` sheets, are not redistributable; the `jeep` by Psionic ships only in
formats the compiler does not read (`.3ds`, `.ms3d`).

The streaming and memory examples reuse `site/assets/gallery/signature-architecture/`, an original
scene of the lessons.

## Scenes modelled in code

Thirty-three scenes are modelled in code for their example and released under
[CC0](https://creativecommons.org/publicdomain/zero/1.0/): nothing in them was taken from another
work. Each has a writer under `scripts/docs/examples/`, seeded so the same code writes the same
bytes on every machine, and is rebuilt, source and cache, by
`node scripts/docs/examples-assets.ts <folder>` with the same compiler arguments as the model
scenes above (`full`, 2 threads, 256 MB, `qem-endpoints`, the default `bc7` texture family);
`long-district` adds its HLOD (`DISTRICT_HLOD`), `particles-responsive` its responsive materials
(`SPARKS_RESPONSIVE`, `SPARKS_MATERIALS`), `a-room-lit-in-advance` its baked light volume
(`ROOM_BAKE`, `lightmapBake`) and `a-world-from-a-world-file` its HLOD and its partition's grids
(`ISLAND_HLOD`, `ISLAND_PARTITION`), as does `coastal-city` (`COASTAL_CITY_HLOD`,
`COASTAL_CITY_PARTITION`), cooked on 4 threads, each written beside its writer
(`scripts/site-caches.ts`).

| Folder | Writer | Source |
| --- | --- | --- |
| `a-model-from-obj/` | `chess-obj.ts` | `chess.obj` and `chess.mtl`: the same board and turned pieces in metres, each piece written where it stands, on a table |
| `a-model-from-usdz/` | `chess-set.ts` | `chess-set.usdz`: one USD text layer in centimetres, six turned shapes instanced thirty-two times |
| `hair-in-groups/` | `hair-strands.ts` | `hair.usda`: one USD text layer in millimetres, the same short cut on three heads as `BasisCurves`, each head a hair group of its own |
| `hair-in-strands/` | `hair-strands.ts` | `hair.usda`: one USD text layer in millimetres, 9,588 strands of hair as a `BasisCurves` prim and the two plinths of the page |
| `smoke-from-a-volume-file/` | `smoke.ts` | `censer.gltf` and 24 `smoke_NN.vdb`, one a frame of a loop: a bronze censer on a terrace, and the density and temperature of its smoke |
| `compressed-textures/` | `courtyard.ts` | `courtyard.gltf` and its five drawn images: glazed tiles, brick, marble, the tiles' and brick's relief |
| `detail-by-pixel-error/` | `avenue.ts` | `avenue.gltf`: an avenue of fluted urns and a bronze knot at a tenth of life size |
| `ten-thousand-objects/` | `ring.ts` | `ring.gltf`: a planet and ten thousand moonlets, four rock shapes in three stones placed ten thousand times |
| `terrain/` | `terrain.ts` | `terrain.gltf`: a valley on a regular two-metre grid and three boulders |
| `terrain-tiles/` | `terrain-tiles.ts` | `terrain-tiles.gltf` and `ground.png`: a textured terrain of three by three tiles, each a mesh and a node of its own |
| `flag/` | `flag.ts` | `flag.gltf`: a flag on a pole over a lawn, its node declaring a cloth pinned along the pole |
| `chalet/` | `chalet.ts` | `chalet.gltf`: a chalet of thin closed shapes, a whitewash ground floor, walls of logs, balcony boards, a shingle roof |
| `instanced-gltf/` | `forest.ts` | `forest.gltf`: a valley, its lake, four tree shapes and a rock placed 4,250 times by `EXT_mesh_gpu_instancing` |
| `a-forest-of-one-tree/` | `one-tree.ts` | `spruce.gltf`: the valley's spruce alone, its foot at the origin, its bark and its needles two meshes; the page draws up to 96,000 copies of it, in two batches (`object.instances`) |
| `cooked-blocks/` | `cooked-blocks.ts` | `blocks.gltf`: forty-eight painted blocks over a stepped plinth, each node declaring a dynamic rigid body |
| `long-district/` | `district.ts` | `district.gltf`: a street two kilometres long in metres, a bus shelter, shop windows, cars, flats with glazed windows, glass towers and a lake, a few models placed many times, each node marked for its HLOD group (`extras.hlod`) |
| `particles-responsive/` | `sparks.ts` | `sparks.gltf`: two swarms of 150 glowing sparks whirling over a floor, one clip; the left swarm's materials keep a responsive temporal history |
| `hero/` | `hero.ts` | `hero.gltf` and `clips.bin`: the library's Hero (`models/hero/`, its `hero.bin` placed beside), a `Root` joint on the floor added above its hips, and seventeen clips written in code, no motion capture: a standing breath, a walk, a jog and a run that carry it forward at its feet, the walk in seven more directions (back, to each side, on each slant), two quarter turns on the spot that turn `Root`, a wave, a greeting, and the two ways up from the floor, each key of those resting its lowest part on the floor; the compiler fits its ragdoll |
| `a-room-lit-in-advance/` | `room-lit-in-advance.ts` | `room.gltf` and `oak.png`: a gallery of 6 by 9 metres under beams, three tall west windows, a red and a teal wall, plaster forms on plinths, a terrace and a hedge outside, and its sun (`KHR_lights_punctual`); its job bakes a light volume (`ROOM_BAKE`, `lightmapBake`) |
| `reflections-from-the-scene/` | `mirror-room.ts` | `gallery.gltf`: a gallery of 10 by 10 metres closed on every side, a teal, a red and an ochre wall and a white one hung with three canvases, a polished stone floor, a mirror ball on a drum, a tall wall mirror, a slatted lantern and plaster forms on plinths |
| `a-model-with-its-details-baked/` | `details-baked.ts` | `courtyard.gltf`, six drawn images and `wall-washer.ies`: a sandstone wall turning a corner on a floor of granite setts, twice over — one copy whose meshes name their height maps, which the compiler bakes into their triangles (`extras.displacementMaps`, `trimmedError`), one flat —, each with its colour and normal maps, and three wall-washers wearing a photometric profile written in code, no measurement, which the compiler cooks (`extras.iesProfile`) |
| `hand-made-mip-levels/` | `hand-made-mips.ts` | `plaza.gltf`, `tiles.dds` and `tiles-hand-made.dds` (BC1, written by `image-files.ts`): a plaza of cream and terracotta tiles 800 metres wide and 670 long, a stone strip and its posts; one file stores its full-size level alone, the other ten levels, nine of them painted by hand, each a colour and its number |
| `pictures-the-compiler-reads/` | `cafe-front.ts` | `cafe.gltf` and six drawn pictures written byte by byte by `image-files.ts`: a brick wall as a BC1 DDS, sandstone paving as a KTX 2.0 of BC7 blocks under Zstandard, ivy as a run-length TGA cut out by its alpha, a sunset poster as a deflated TIFF, a chalkboard as a Photoshop document of two layers and their composite, and a neon sign as an OpenEXR of half floats up to thirty times white; the café front at nightfall they dress, its shop window opening on a lit interior (counter, coffee machine, shelves of cups, pendant lamps), its door, curtained windows, A-frame sign and lantern |
| `kept-triangles/` | `kept-triangles.ts` | `geometry.gltf` and `setting.bin`: the library's Marble Bust (credited above, its `marble_bust_01.bin` and textures placed beside) four times in a row, each mesh naming the share of its triangles its finest level keeps (`extras.keptTriangles`: 1, 0.25, 0.06, 0.015), on dark stone pedestals in a plaster gallery of a floor, a back wall and two return walls, written in code |
| `cushion/` | `cushion.ts` | `cushion.gltf`: a velvet cushion of 56 cm (`KHR_materials_sheen`), one mesh of two morph targets that move its positions and its normals — pressed in its middle by a hand, wrung about the vertical —, and a clip of six seconds moving their weights |
| `two-materials-one-mesh/` | `glazed-vase.ts` | `vase.gltf`: a potter's vase dipped in glaze, one mesh of two primitives — the glazed top and the bare clay foot, cut along a glaze line with ten seeded drips —, on a turned pedestal |
| `a-road-bent-by-the-compiler/` | `bent-road.ts` | `circuit.gltf` and its two drawn images, asphalt and mown grass: a race circuit of 409 metres with a 14 m hairpin and a chicane on a field ringed with pines, its road 102 copies of one straight 4 m tile, its rail 102 copies of one straight piece and its grass verges 73 copies of one straight piece a side, each node naming the curve, the banking, the offset and the scale the compiler bends it along (`extras.splineMesh`), one more tile, unbent, on the grass inside the hairpin, and empty nodes marking the centre line |
| `a-world-from-a-world-file/` | `island-world.ts` | `island.t3dworld` and sixteen glTF models under `models/`: an island 1.4 km across — its ground in tiles, a village and its church, farms and their fields, three windmills whose sails turn in a clip, a lighthouse, oaks and spruces whose far levels are voxels (the spruce's where its voxels beat its triangles, the oak's from its second level, `voxelLevel`), dry-stone walls built as assemblies of three stones, rocks, bales, a pier and boats, and six villagers, `hero/`, the Hero of `hero.ts` playing their clips on the GPU (its `hero.bin` placed beside) — placed as 1,600 actors by the world file, each with its object settings; its job cuts three grids and builds three HLOD levels (`ISLAND_PARTITION`, `ISLAND_HLOD`) |
| `coastal-city/` | `coastal-city.ts` | `city.t3dworld` and its glTF models under `models/`: an invented port city two kilometres square — a downtown of towers and a crowned skyscraper, residential blocks, steep hills, a park and its fountain, a seafront, a suspension bridge to a peninsula, a lighthouse, piers and a pleasure pier, a hilltop lookout, its ground and streets in height-field tiles — and a far field of mountains, coves, farms and villages out to the horizon, placed as actors by the world file; its job cuts two grids and builds five HLOD levels (`COASTAL_CITY_PARTITION`, `COASTAL_CITY_HLOD`); its plan, `city-plan.json`, beside `source/`, holds the roads, lanes, signals and spawns its page reads |
| `hlod-layers/` | `hamlets.ts` | `hamlets.gltf`: one hamlet three times over on a green — a cottage, a barn, a church tower, a well, a fenced garden, a low wall with a gateway, three trees —, untextured, in metres, each copy marked for a chain of HLOD layers of its own (`HAMLETS_HLOD`): merged, approximated, simplified |
| `animals/` | `animals.ts` | `horse.gltf` and `crane.gltf`, each a smooth mesh skinned to a skeleton that is no person's, and its breath (`idle`), its feet still: a bay horse of fifteen hands — croup, back and withers, a neck of two bones, a head, a tail of four, and each leg of five down to its hoof (thigh, gaskin, cannon, pastern, hoof; arm, forearm, cannon, pastern, hoof) — and a crane 1.6 m tall — rump and keel, a neck of two bones, a head, a tail, each leg of thigh, drumstick, shank and foot, each wing of three bones held half open —, the horse's mane and tail and the crane's feathers a little uneven (seeded); each cooked alone (`cache-horse/`, `cache-crane/`), a compile fitting one skeleton's ragdoll, a creature's: its hind legs, fore legs, tail and wings read from its tree |
| `interchange-fbx/`, `interchange-maya/`, `interchange-blend/`, `interchange-alembic/`, `interchange-unity/` | `interchange.ts`, `interchange-text.ts`, `interchange-binary.ts` | one toy rocket — a turned hull and nose, a chrome band, a porthole, three fins placed from one, a nozzle, five paints — written in each format by script, none converted from another, and none opened in the tool it stands for (the `.blend` and the `.abc` have only been read by this compiler): `rocket.fbx` (ASCII FBX 7.4 in centimetres, Phong materials), `rocket.ma` (Maya ASCII in centimetres, `standardSurface` shaders, the fins one shape instanced by `parent -add`; it writes its smooth surfaces' normals per point and leaves out the `-ch` count, where Maya writes per-corner normals and the count, see `interchange-text.ts`), `rocket.blend` (a Blender 4 file standing Z up, from the format's own description: its blocks and a `DNA1` block of the structures it holds, `Principled BSDF` node trees), `rocket.abc` (an Alembic archive on Ogawa, in metres, face sets naming the paints) and a Unity project (`Assets/`: the FBX and its `.meta`, five Standard-shader `.mat` files, the scene `LaunchPad.unity` placing the FBX as a prefab instance and painting it) |

## Public animation samples

- `animated-morph-cube/source/AnimatedMorphCube.glb`: [AnimatedMorphCube](https://github.com/KhronosGroup/glTF-Sample-Assets/tree/main/Models/AnimatedMorphCube), © 2017 Public, [CC0](https://creativecommons.org/publicdomain/zero/1.0/). The file is redistributed unchanged.

It is the Khronos glTF Sample Assets `glTF-Binary` download. Its compiled cache is generated by `pnpm run compile:caches` and is not tracked.

## NVIDIA ORCA scenes

Too heavy for git, these sources are assets of the release
[`scenes-orca-1`](https://github.com/pasquelin/Trillion3D-site/releases/tag/scenes-orca-1), with
their licence texts. `pnpm run compile:caches` downloads each into `.scenes/` (git-ignored, never
served), refuses it unless its sha256 is the one `scripts/site-caches.ts` declares, and compiles
its cache (`full`, 4 threads, 8 GB, `qem-endpoints`); only the cache is published.

- `emerald-square/`, from `emerald-day.glb` (sha256
  `06866a47db0a96ae53024fbfb0ebfb8309165083f69243e5131d3ba1734bddb5`):
  [NVIDIA Emerald Square](https://developer.nvidia.com/orca/nvidia-emerald-square), Day version,
  by Nicholas Hull, modified by Kate Anderson (NVIDIA), with Nir Benty; foliage contributed by
  [SpeedTree](https://www.speedtree.com/). © 2017 NVIDIA Corporation,
  [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/). The glTF is a
  conversion of the ORCA FBX with Blender 5.2.1: frame 1, no decimation, no texture resize; DDS
  textures decoded to PNG, the specular map's packing (occlusion, roughness, metalness) applied,
  DirectX normals' green inverted, fully opaque materials marked opaque. The conversion is shared
  under the same licence. Used by `a-walk-across-emerald-square`.
- `bistro/`, from `bistro-exterior-uv.glb` (sha256
  `296f71e62f9de576d2ba1b93cdb2b4efea589cbc773e9084e2f4253829edaf8d`):
  [Amazon Lumberyard Bistro](https://developer.nvidia.com/orca/amazon-lumberyard-bistro), exterior,
  from NVIDIA's Open Research Content Archive. Amazon Lumberyard, 2017,
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The glTF is a conversion of the
  ORCA `BistroExterior.fbx` with Blender 5.2.1: frame 1 (the wind animations frozen), no
  decimation, no texture resize, the specular map's packing applied, DirectX normals' green
  inverted. One change for the cook: the 114 texture coordinates of the metal sheets of meshes 781
  and 800 (`MASTER_Grain_Metal`) that lay beyond 256 texture periods are folded into [0, 1), since
  the engine refuses a triangle spanning more periods than a page holds (`T3D-E041`). The file as
  converted, `bistro-exterior.glb`, stays beside it in the release. Used by
  `a-walk-down-the-bistro-street`.

## Files written for their example

These files were made for their example and are released under
[CC0](https://creativecommons.org/publicdomain/zero/1.0/): nothing in them was taken from another
work. Each was generated once, from seeded noise or geometry, and is committed as is; the page reads
it as a user would read their own file.

| Folder | Files | What |
| --- | --- | --- |
| `shapes-from-an-svg/` | `dusk.svg` | a landscape at dusk in layered filled paths, the papercut's source |
| `avif-textures/` | `landscape-q90.avif` … `landscape-q10.avif`, `branch.avif` | a mountain lake at dusk, 1600×800, at four AVIF qualities, and an olive branch with alpha, painted from seeded noise and encoded with ImageMagick (libheif, AV1) |
| `printable-parts/` | `gear.stl`, `vase.ply`, `bolt.amf`, `knot.3mf` | an 18-tooth involute spur gear (binary STL), a twisted nine-lobed vase with vertex colours (binary PLY), an M10 bolt and its nut in two materials (zipped AMF), a trefoil knot tube (3MF package) |
| `voxel-models/` | `lighthouse.vox`, `castle.vox`, `balloon.vox` | three MagicaVoxel models, format version 150 (`SIZE`, `XYZI`, `RGBA`) |
| `a-toolpath-in-lines/` | `star-tower.gcode` | a twisted six-point star tower with a round bore, sliced for a 220 mm Marlin printer: walls, infill, skins, skirt, retractions, arcs, Cura-style `;LAYER:` and `;TYPE:` comments |
| `a-lamp-with-a-profile/` | `narrow-spot.ies`, `wide-wash.ies`, `batwing.ies`, `faceted-reflector.ies` | four downlights' IES photometric files (IESNA LM-63-2002, type C, absolute candela), their distributions written as functions of the angle by `scripts/docs/examples/ies-profiles.ts`, no measurement: a 12° spot, a wash cut at 44°, a batwing whose two wings lie in its 90° plane (half a lamp, mirrored), a faceted reflector's hot core in three striations |
| `coastal-city/` | `key-art.webp` | the key art of the game's loading screen, 1920×1080: the page's first view of the cooked city, drawn by this engine and encoded as WebP by `scripts/docs/coastal-city-key-art.ts` |
| `light-that-bounces/` | `source/room.gltf`, `source/room.bin` | a room for bounced light, cooked with `qem-endpoints` from `COMMITTED_SOURCES` (`scripts/site-caches.ts`) |

`compressed-mesh-input/source/` holds Marble Bust 01 by Rico Cilliers
([Poly Haven](https://polyhaven.com/a/marble_bust_01), CC0, 1k textures), the mesh of
`models/marble-bust/` in one glTF three ways: its original floats (`plain.bin`, the library's
`marble_bust_01.bin`, placed there with its three textures by `LIBRARY_FILES`),
`KHR_draco_mesh_compression` (`draco.bin`, draco-core 2.1.0) and `EXT_meshopt_compression` with
`KHR_mesh_quantization` normals and texture coordinates (`meshopt.bin`, meshoptimizer 0.25). It is
cooked from `COMMITTED_SOURCES`.

## HDR images

`lit-by-an-hdr-image/` holds three equirectangular Radiance images (`.hdr`, 1024×512, the 1k
downloads), unchanged, from [Poly Haven](https://polyhaven.com/license), CC0:

| File | Image | Authors |
| --- | --- | --- |
| `plains.hdr` | [Rosendal Plains 2](https://polyhaven.com/a/rosendal_plains_2) | Dimitrios Savva (photography), Jarod Guest (processing) |
| `sunset.hdr` | [Venice Sunset](https://polyhaven.com/a/venice_sunset) | Greg Zaal |
| `harbour.hdr` | [Golden Bay](https://polyhaven.com/a/golden_bay) | Greg Zaal |

`refraction-through-a-cube-map` reads the same three images, as the cube of its sky light.

## Ground photographs

`a-meadow-in-the-wind/` holds three ground textures from [Poly Haven](https://polyhaven.com/license),
CC0, each its colour (`_diff`, the 2k download recompressed) and its roughness (`_rough`,
brought down to 1k): the ground of the meadow under its blades.

| Files | Texture | Author |
| --- | --- | --- |
| `rocky_terrain_02_*.jpg` | [Rocky Terrain 02](https://polyhaven.com/a/rocky_terrain_02) | Amal Kumar |
| `grass_ground_*.jpg` | [Grass Ground](https://polyhaven.com/a/grass_ground) | Charlotte Baglioni |
| `grass_path_2_*.jpg` | [Grass Path 2](https://polyhaven.com/a/grass_path_2) | Rob Tuytel |
