# Art references

See [flight staging](../docs/design.md#flight-staging) and [part popovers](../docs/design.md#part-popovers) for examples of how part silhouettes, selection markers and controls fit together. The [flight](../docs/design/flight.png) and [assembly](../docs/design/vab.png) references show the full scene.

## Paint and fixed materials

The game selects a [model factory](../src/render/palette.ts) when it opens a system. Give each painted builder a required first argument of type `Paint`. Call `models.create(builder, ...args)` so it receives the scene's paint. Use the same finish in WebGL, Canvas and decals. The standalone game uses Solar orange.

| Material name       | Use                                                       |
| ------------------- | --------------------------------------------------------- |
| `paint.primary`     | Identification bands, flags, badges and new suit markings |
| `paint.dark`        | Rails and secondary structural details                    |
| `paint.illuminated` | Decorative light strips on a lit material                 |

Use the shared `panel`, `metal` and `safety` colors for fixed finishes. Keep warning lights, hot engines, planets and crew skin independent of the system color.

Each rocket starts with the system color. Use `vehicleModels(design)` for the ship and its equipment so a repaint follows it into flight and nearby fleet views. For example, a blue rocket on a green pad keeps blue landing legs and a blue main parachute. The pilot's interface theme affects controls only.

### Blender exports

Name paint materials exactly as shown in the table. Keep each finish in a separate material slot. Preserve the authored roughness, metalness and emission strength. Keep the base texture neutral where the game applies color.

After loading a GLB, pass its scene to the [imported model builder](../src/render/imported.ts). It clones the hierarchy and copies each painted material once per instance. Other materials stay shared.

```ts
const station = models.create(importedModel, stationAsset.scene)
const ship = vehicleModels(design).create(importedModel, shipAsset.scene)
```

## Reusable concept models

These models are starting points for new artwork. They run independently of the game.

### Family and diameter study

Run the [family generator](concepts/families.py) from the repository root with Node 24 and Blender 4.5 LTS. FFmpeg with libwebp makes the portable review smaller when available. The generator reads the game palette and poses the [Terran pilot](concepts/pilot-reference.ts) using the existing EVA rig.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/families.py
```

Append `-- --game` to the command to rebuild [the flight hardware](../src/render/stacks.json). The game supplies heated engine bells, separable joints and user-installed service module panels. The Pico bus includes its fixed arrays. The two fairings are probe shells without a deployable payload bay.

Open `.scratch/parts/families/Review.html` offline to compare the common-scale lineup, joined and exploded hardware, engines, cabin sections and a VAB fit prototype. The two editable scenes are `Families.blend` and `Exploded.blend`. Isolate one collection in the Outliner to work on a vehicle. The seat sections and five transitions sit on separate rows. Save edits elsewhere before regenerating. The [interface proposal](concepts/families.md) explains the dimensions and fit tests.

### Rocket part studies

Run [the part generator](concepts/parts.py) from the repository root with Blender 4.5 LTS and Node 24. The script reads the game palette through Node.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/parts.py
blender -b --factory-startup --python-exit-code 1 -P art/concepts/parts.py -- --assembled
blender -b --factory-startup --python-exit-code 1 -P art/concepts/parts.py -- --widths
```

Open `.scratch/parts/Parts.blend` for the exploded view with 2.4 m tanks or `.scratch/parts/Assembled.blend` for the joined view with 4.4 m tanks. Each command also renders a PNG alongside the scene. The exploded run adds `Underside.png` for inspecting the backs and mating surfaces. Save edits separately before regenerating.

In `Widths.blend`, each row uses a different nominal diameter (1.25, 2 and 3.25 m from top to bottom). The tanks are all 2.4 m long. These sizes are visual studies only.

From left to right, the collections are Mariner, Foundry and Prism. Each crew pod has a `Main parachute mount` at its top face. Parent any `Packed main` to that empty and clear the pack’s local location and rotation to seat it. The exploded view adds 0.33 m of clearance for inspection.

### Complete vehicle studies

Run the [fleet generator](concepts/fleet.py) with the same setup to compare three different roles per diameter.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/fleet.py
```

Open `.scratch/parts/Fleet.blend` and isolate the Light, Medium or Heavy collection. The scene uses metres. The diameter describes the stack joint, so wings, legs and other equipment can extend beyond it. Each cabin carries a separate parachute on its top mount.

| Joint  | Left                        | Centre                         | Right                     |
| ------ | --------------------------- | ------------------------------ | ------------------------- |
| 1.25 m | D Kestrel · Sounding rocket | E Beetle · Survey pod          | F Skimmer · Winged return |
| 2 m    | G Argent · Orbital launcher | H Crater · Lander              | I Pelagic · Tug           |
| 3.25 m | J Summit · Heavy lift       | K Arcade · Passenger transport | L Farpoint · Deep space   |

The generator renders each collection from the front and rear, keeping column order fixed. Compare the vehicles at the same scale in `Lineup.png`. These studies explore appearance only. The roles and dimensions do not change the playable catalogue.

### Orbital and launch studies

Run [the orbital generator](concepts/orbital.py) from the repository root using the same Blender and Node setup.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/orbital.py
```

Open `.scratch/parts/Orbital.blend` and isolate a vehicle collection. The script renders each design from the front and from below and behind. Each image frames its subject independently. Diameters refer to the nominal stack joint. The models use original proportions and geometry throughout.

| Joint  | Study      | Reference and design decision                                                                                                                                                                                       |
| ------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.25 m | D2 Kestrel | [NASA Gemini spacecraft](https://ntrs.nasa.gov/api/citations/19660029776/downloads/19660029776.pdf#page=37) inspired the split between the ribbed return capsule and the white equipment adapter.                   |
| 1.25 m | F2 Skimmer | [ESA Space Rider](https://www.esa.int/sl/articles/about-us/directorates/space-transportation/space-rider/plasma-hot-space-rider-tests-for-belly-and-flaps) informed the flat dark belly and short control surfaces. |
| 2 m    | G2 Argent  | [ESA European Service Module](https://www.esa.int/ESA_Multimedia/Images/2026/01/European_Service_Module_heads_to_the_Moon) informed the four solar wings, attitude jets and auxiliary engines.                      |
| 2 m    | H2 Crater  | [NASA Apollo lunar module](https://www.nasa.gov/wp-content/uploads/static/history/alsj/LM04_Lunar_Module_ppLV1-17.pdf) informed the separate ascent cabin and landing platform.                                     |
| 3.25 m | J2 Summit  | [ESA Ariane 6](https://www.esa.int/ga/articles/about-us/directorates/space-transportation/launch-vehicles/ariane-6-overview) informed the twin boosters flanking the core and the covered payload.                  |

These models explore how a small part might look after separation in space. The thrusters, panels and control surfaces are static. The four cabins retain the game's common parachute attachment convention. Summit carries a payload fairing.

### Individual components

Build the three standalone parts in Blender 4.5 LTS and check the exports with Node 24 after `npm ci`.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/components.py
node tests/harness/components.ts
```

The [generator](concepts/components.py) writes editable Blender scenes, GLBs and front, rear and mounting views to `.scratch/parts/components/`. Regeneration replaces those files. The [Three.js harness](../tests/harness/components.ts) checks the exported mounting planes, nozzle locations and paint isolation. Coordinates below are in metres in the Y-up GLBs.

| Asset                      | Attachment points                                                                                                |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Kestrel · Return capsule   | `StackBase` at the origin and `ParachuteSeat` at Y = 1.32. The parachute and service section are separate parts. |
| Argent · Attitude thruster | `HullPad` at the origin. The part extends along +Z. Four `Exhaust` markers point along ±X and ±Y.                |
| Summit · Inline separator  | `StackBase` at the origin and `StackTop` at Y = 0.384. The 3.25 m joint has an open centre and external clamps.  |

The game fits Kestrel to Pioneer, Argent to Puff and Surge RCS, and Summit to the inline separator. Scout keeps the white shell. These are visual replacements within the existing attachment dimensions. The game adds a forward-facing nozzle to Argent for radial thrust.

After editing the Blender generator, regenerate the checked-in game data from the repository root.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/components.py -- --game
node --test tests/components.test.ts
```

The [game renderer](../src/render/components.ts) unpacks each model on first use. The [asset file](../src/render/components.json) contains compressed profiles for round surfaces, indexed meshes for other shapes, and transforms for repeated fittings. It ships in both the web and standalone builds. The GLBs and Blender scenes stay out of the game download.

### Surveyor spacecraft

Run [the generator](concepts/surveyor.py) from the repository root with Blender 4.5 LTS.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/surveyor.py
node tests/harness/surveyor.ts
```

Open `dist/concepts/Surveyor.blend` to edit the scene or use `dist/concepts/Surveyor.glb` in a viewer. The six solar panel hinges deploy over frames 1 through 97. The generator reimports the GLB and checks all three paint slots and both wing tips at five frames. The [Three.js test](../tests/harness/surveyor.ts) checks the paint, fixed hardware and panel motion on four copies of the export.

Keep changes in the generator or save a separate copy of the scene. Regeneration overwrites the outputs and `npm run build` clears `dist/`.

### Meridian launch tower

After `npm ci`, import [meridianTower](concepts/meridian-tower.ts) and add the returned Three.js mesh to your scene. The mesh uses vertex colors. Its local origin lies at deck height, with Y up and the platforms facing +X. Set the position and Y rotation to replace the prototype's pad placement.

To inspect the geometry without a browser, run from the repository root.

```sh
node --input-type=module <<'JS'
import { meridianTower } from './art/concepts/meridian-tower.ts'
import { systemModels } from './src/render/palette.ts'
const tower = systemModels('green').create(meridianTower)
console.log(tower.geometry.attributes.position.count)
JS
```

## Terra coastline

After changing [Terra’s globe](../public/terra.png), run `python3 art/terra-coast.py` with Pillow installed. Commit the resulting [land coverage](../src/world/terra-coast.json) so the horizon and headless flight sample the same coastline. The launch valley adds finer shoreline detail at Meridian.
