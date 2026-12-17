# Art references

See [flight staging](../docs/design.md#flight-staging) and [part popovers](../docs/design.md#part-popovers) for examples of how part silhouettes, selection markers and controls fit together. The [flight](../docs/design/flight.png) and [assembly](../docs/design/vab.png) references show the full scene.

## Reusable concept models

These models are starting points for new artwork. Both run independently of the game.

### Surveyor spacecraft

Run [the generator](concepts/surveyor.py) from the repository root with Blender 4.5 LTS.

```sh
blender -b --factory-startup --python-exit-code 1 -P art/concepts/surveyor.py
```

Open `dist/concepts/Surveyor.blend` to edit the scene or use `dist/concepts/Surveyor.glb` in a viewer. The six solar panel hinges deploy over frames 1–97. The generator reimports the GLB and checks both wing tips at five frames.

Keep changes in the generator or save a separate copy of the scene. Regeneration overwrites the outputs and `npm run build` clears `dist/`.

### Meridian launch tower

After `npm ci`, import [meridianTower](concepts/meridian-tower.ts) and add the returned Three.js mesh to your scene. The mesh uses vertex colors. Its local origin lies at deck height, with Y up and the platforms facing +X. Set the position and Y rotation to replace the prototype's pad placement.

To inspect the geometry without a browser, run from the repository root.

```sh
node --input-type=module -e "import { meridianTower } from './art/concepts/meridian-tower.ts'; console.log(meridianTower().geometry.attributes.position.count)"
```
