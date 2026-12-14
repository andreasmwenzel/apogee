# Working on Apogee

Apogee is a browser spaceflight game. New vehicles start empty. Players decide what to build, which ship to fly and how much assistance to use. Preserve existing fleets and player-built designs when changing storage.

## Start here

Use Node 24 and `npm ci` in a fresh checkout. `npm run dev` serves Vite and the WebSocket relay. The default entry opens Career for a new pilot. Append `?mode=sandbox` for all parts or `?mode=campaign` for training expeditions. Use an isolated browser profile for playtests.

[The entry point](src/app.js) connects the browser controllers. For a button, find its `a="..."` or `data-do` value in `src/ui`, then follow that string through [input handling](src/app/controls.js) and `action()` in the entry point. Flight commands go through `send()` to [session dispatch](src/flight/session.js). A flight can run in Node without importing the UI.

| Change | Start with | Focused checks |
| --- | --- | --- |
| Parts, snapping, stages | [catalog](src/vehicle/catalog.js), [assembly](src/vehicle/assembly.js), [sockets](src/vehicle/attachment.js), [workshop](src/app/workshop.js) | `freeform.test.js`, `test:assembly` |
| Flight physics or fuel | [integration](src/flight/sim.js), [propulsion](src/flight/propulsion.js), [session](src/flight/session.js) | `sim.test.js`, `framework.test.js`, `test:flight` |
| Worlds, sunlight or exploration | [bodies](src/world/system.js), [ephemeris](src/world/ephemeris.js), [Terra sites](src/world/terra.js) | `solar.test.js`, `test:progress` |
| Career, saves or rewards | [profile](src/app/profile.js), [career](src/progress/career.js), [event handling](src/app/flight-events.js) | `profile.test.js`, `career.test.js`, `test:progress` |
| Ships, replay or fuel exchange | [fleet controls](src/app/fleet-actions.js), [registry](src/fleet/registry.js), [rendezvous](src/fleet/rendezvous.js) | `registry.test.js`, `test:fleet` |
| Multiplayer | [rooms](src/app/rooms.js), [browser client](src/fleet/client.js), [relay](server/fleet.js) | `fleet.test.js`, `test:fleet` |
| Map camera or orbit display | [navigation](src/app/navigation.js), [camera](src/map/camera.js), [drawing](src/map/draw.js) | `map.test.js`, `test:map` |
| Vehicle visuals or flight scene | [scene](src/render/scene.js), [viewport](src/render/viewport.js), [vehicle layer](src/render/vehicle-layer.js), [meshes](src/render/rocket.js) | `test:assembly`, `test:flight` |
| Moon missions and transfers | [guidance](src/flight/expedition.js), [routes](src/flight/routes.js), [flight actions](src/app/flight-actions.js) | `expedition.test.js`, `test:mission` |
| Scored expeditions | [campaign](src/campaign/index.js) coordinates [ascent](src/ascent), [approach](src/approach) and [descent](src/descent) | `campaign.test.js`, `contracts.test.js`, `test:campaign` |

## Verify a change

- Run one Node test with `node --test tests/profile.test.js` or all of them with `npm test`.
- Browser suites use Playwright's Chrome channel. Run `npm run build` after source edits, then a focused command such as `npm run test:map`. The tests read `dist` directly. `npm run test:browser` builds and runs all groups.
- For rendering changes check WebGL and the Canvas fallback. [Style order](src/styles/index.js) is explicit so JavaScript imports can move without changing the cascade.
- Use [the extension guide](ARCHITECTURE.md) for units, time, save formats and ownership. The [screenshot gallery](docs/screenshots/README.md) helps identify a screen by appearance.

## Conventions

Keep simulation rules deterministic and independent of browser clocks, storage and rendering. Keep catalog indices and body IDs stable because checkpoints refer to them. Treat `dist/` as build output and `releases/Apogee-classic.html` as a historical artifact. Match the existing ES module and Preact style. For changed JS and JSX files use `npx prettier --write --no-semi --single-quote --print-width 110 <files>`.
