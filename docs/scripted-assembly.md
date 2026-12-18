# Build a spacecraft in TypeScript

With Node 24, run the [four-booster example](../scripts/four-boosters.ts) from the repository root.

```sh
node scripts/four-boosters.ts > Quartet.json
```

Open Sandbox and choose **Blueprints** in an empty assembly bay or **Flight plan** for a complete rocket. Click **Import**, choose the file and select **Quartet** under Saved designs. Import adds a copy to the library. Selecting it replaces the current stack and supports Undo. Use **Assembly** to edit it or **To launchpad** to fly. **Export** writes the current complete design, including edits. Career checks research and paint before accepting a file.

![Quartet after loading the blueprint in the assembly bay](design/blueprint-rocket.webp)

![The flight plan with the imported design and export controls](design/blueprint-plan.webp)

## Construction

Use [available()](../src/vehicle/catalog.ts) to list catalogue IDs. Give each fitted part or symmetry group a unique local name. A function that accepts a craft and a host name can fit the same subassembly on different designs.

```ts
import { Spacecraft } from './src/vehicle/blueprint.ts'
import { compile } from './src/vehicle/assembly.ts'

const ship = new Spacecraft()
  .stack('command', 'pod-scout')
  .stack('core', 'tank-t-64')
  .stack('main', 'engine-vector')

ship
  .attach('clamps', 'separator-radial-separator', 'core', { at: 0.45, angle: 0, copies: 2 })
  .attach('aux', 'tank-t-12', 'clamps')
  .attach('motors', 'engine-swift', 'aux')
  .fill('aux', 75)
  .fill('aux', 20, 1)
  .pump('aux', 'core')

const config = ship.build()
const stages = compile(config)
```

- Stack from nose to tail. Fit inline separators to the pod or the engine immediately above a joint. Fit parachutes to the pod.
- Surface positions use a fraction from base to top and an angle in radians. Symmetry uses 1, 2 or 4 copies with the same defaults as the VAB. A branch takes its separator's place and inherits its symmetry. Attach engines and accessories to the new branch name.
- Fill percentages are integers from 0 through 100. Omit the zero-based copy number to fill all copies. Pumps mirror by default. Pass a pair of copy numbers as the third argument to connect just those copies.
- Build returns an independent game design. Use the normal staging editor or `editStaging`, then pass that design to the flight session or `writeBlueprint(name, config)`. Read an exported file with `readBlueprint(text)` to get its name and design.

Files contain data only. The current format targets complete, connected VAB stacks with explicit separators. It omits loose parts, construction handles, camera settings and pilot state. The 32-row stack limit and single radial propulsion group still apply. Older templates with built-in massless joints need real separators before export.
