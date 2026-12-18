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

These models are starting points for new artwork. Both run independently of the game.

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
