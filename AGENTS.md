# Working on Apogee

Apogee is a browser spaceflight game. New vehicles start empty. Players decide what to build, which ship to fly and how much assistance to use. Preserve existing fleets and player-built designs when changing storage.

## Start here

Use Node 24 and `npm ci` in a fresh checkout. `npm run dev` serves Vite and the WebSocket relay. The default entry opens Career for a new pilot. Append `?mode=sandbox` for all parts or `?mode=campaign` for training expeditions. Use an isolated browser profile for playtests.

## Find the code for a task

[The entry point](src/app.ts) wires controllers and selects the current screen in `paint()`. Search for a button's action string in [the UI](src/ui) and [the controllers](src/app). For example, `rg -n 'stageLock' src tests` finds the lock button, the controller, the command and the tests. For a dynamic action such as `fit-pod-scout`, search for the prefix `fit-`.

| Task                             | Where to edit                                                                                                                                                                                           | Focused checks                                              |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------- |
| Buttons, keys and touch          | [Input events](src/app/controls.ts), [held axes and throttle](src/app/held-controls.ts), [action routing](src/app.ts), [typed commands](src/app/controllers.ts)                                         | `test:flight`, `test:map`                                   |
| Launchpad and flight plan        | [Pad](src/ui/launchpad.tsx), [shared vehicle summary](src/ui/vehicle-summary.tsx), [plan](src/ui/plan.tsx), [rehearsal](src/vehicle/rehearsal.ts)                                                       | `rehearsal.test.ts`, `test:flight`                          |
| Parts and blueprints             | [Catalog and tiers](src/vehicle/catalog.ts), [design conversion](src/vehicle/parts.ts), [parts library](src/ui/part-library.tsx), [assembly screen](src/ui/assembly.tsx)                                | `freeform.test.ts`, `test:assembly`                         |
| Drag, snap and undo              | [Drag preview](src/app/part-drag.ts), [sockets](src/vehicle/attachment.ts), [placement and geometry](src/vehicle/assembly.ts), [edits and history](src/app/workshop.ts)                                 | `freeform.test.ts`, `test:assembly`                         |
| Stages and separation            | [Order](src/vehicle/staging.ts), [stage rail](src/ui/staging.tsx), [drag](src/ui/stage-drag.ts), [fireStageGroup](src/flight/propulsion.ts)                                                             | `staging.test.ts`, `test:assembly`                          |
| Flight clock, pause and warp     | [Frame loop](src/app/frame.ts), [command validation](src/flight/commands.ts), [tick and events](src/flight/session.ts)                                                                                  | `framework.test.ts`, `test:flight`                          |
| Flight physics and steering      | [Integration](src/flight/sim.ts), [fuel and thrust](src/flight/propulsion.ts), [RCS](src/flight/rcs.ts), [wheels](src/flight/wheels.ts), [coaching](src/flight/coach.ts)                                | `sim.test.ts`, `rcs.test.ts`, `wheels.test.ts`              |
| Reentry and landing              | [Heat and stress](src/flight/loads.ts), [parachutes](src/flight/parachute.ts), [impact](src/flight/impact.ts), [surface](src/world/surface.ts)                                                          | `impact.test.ts`, `test:mission`                            |
| Moon, planet and station flights | [Moon transfers](src/flight/moon-transfer.ts), [planet routes](src/flight/routes.ts), [landing and return](src/flight/expedition.ts), [docking](src/flight/docking.ts)                                  | `expedition.test.ts`, `test:mission`                        |
| Maneuver nodes                   | [Editor](src/ui/maneuver.tsx), [navigation](src/app/navigation.ts), [planning and burns](src/flight/maneuvers.ts), [flight actions](src/app/flight-actions.ts)                                          | `maneuvers.test.ts`, `test:mission`                         |
| Map and orbit display            | [Inspector](src/ui/map.tsx), [camera](src/map/camera.ts), [drawing](src/map/draw.ts), [traffic](src/map/sandbox.ts)                                                                                     | `map.test.ts`, `sandbox.test.ts`, `test:map`                |
| Worlds and exploration           | [Bodies](src/world/system.ts), [sunlight](src/world/ephemeris.ts), [Terra sites](src/world/terra.ts), [EVA](src/flight/eva.ts)                                                                          | `solar.test.ts`, `eva-pack.test.ts`, `test:progress`        |
| Career and rewards               | [Research](src/progress/career.ts), [objectives](src/progress/program.ts), [events](src/app/flight-events.ts), [research screen](src/ui/research.tsx)                                                   | `career.test.ts`, `test:progress`                           |
| Saves and old checkpoints        | [Profile and drafts](src/app/profile.ts), [checkpoint schema](src/flight/checkpoint.ts), [snapshot and restore](src/flight/session-state.ts), [fleet records](src/fleet/registry.ts)                    | `profile.test.ts`, `checkpoint.test.ts`, `registry.test.ts` |
| Ships, replay and fuel exchange  | [Tracking](src/ui/tracking.tsx), [fleet actions](src/app/fleet-actions.ts), [registry](src/fleet/registry.ts), [rendezvous](src/fleet/rendezvous.ts)                                                    | `registry.test.ts`, `test:fleet`                            |
| Multiplayer                      | [Rooms](src/app/rooms.ts), [client](src/fleet/client.ts), [protocol](src/fleet/protocol.ts), [relay](server/fleet.ts)                                                                                   | `fleet.test.ts`, `test:fleet`                               |
| Vehicle rendering                | [Scene layout](src/render/scene.ts), [WebGL viewport](src/render/viewport.ts), [vehicle layer](src/render/vehicle-layer.ts), [meshes](src/render/rocket.ts), [Canvas](src/render/canvas-vehicle.ts)     | `test:assembly`, `test:flight`                              |
| HUD and responsive layout        | [Flight UI](src/ui/flight.tsx), [style order](src/styles/index.ts), [instruments](src/styles/instruments.css), [viewport](src/styles/viewport.css), [mobile cockpit](src/styles/cockpit-responsive.css) | `test:flight`, `test:mission`                               |
| Scored expeditions               | [Campaign](src/campaign/index.ts), [handoff](src/campaign/handoff.ts), [ascent](src/ascent), [approach](src/approach), [descent](src/descent)                                                           | `campaign.test.ts`, `contracts.test.ts`, `test:campaign`    |
| Startup and offline build        | [Startup](src/startup.ts), [Vite](vite.config.ts), [standalone packaging](scripts/standalone.ts), [server](server/start.ts)                                                                             | `test:progress`, `node tests/offline.ts`                    |

Before modeling a spacecraft or launch site, check the [art guide](art/README.md) for the Surveyor spacecraft and Meridian tower generators.

## Work from main

- Start a short-lived branch from current `origin/main`. In an assigned worktree keep its branch. Fetch before starting and rebase your own branch on `origin/main` before opening a PR. Keep unrelated edits intact.
- Use a small PR into `main` for one change. Include the behavior, checks run and any follow-up. Keep the trunk playable.
- When another agent is working nearby, agree on shared types and edit separate files. Pass explicit paths to writing commands if your checkout has unrelated changes. No command stages or commits files for you.

## Verify a change

The table lists Node test files under [tests](tests) and npm scripts in [package.json](package.json). For a headless flight, start with [the session example](ARCHITECTURE.md#one-flight-session). [Assembly fixtures](tests/assembly-helpers.ts) build Node test vehicles. In Chrome, use [the browser helpers](tests/browser-helpers.ts), [controlled clock](tests/flight-driver.ts) and [reference vehicle](tests/vehicle.ts).

- `npm run fmt` writes changed files. `npm run lint` checks changed code with type information. These commands use changes since the common ancestor with `origin/main`, including local commits, staged edits and untracked files. Offline fallbacks are local `main` and then `HEAD`.
- Scope any of the three commands with explicit paths (`npm run fmt -- src/flight/sim.ts`), `-- --staged` or `-- --all`. Staged mode refuses partially staged files. Use `npm run fmt -- --check` to inspect formatting or `npm run lint -- --fix` to apply safe lint fixes. `npm run fix` runs both tools in one pass.
- `npm run typecheck` checks the whole project. Run `npm run check` before handoff for the same formatting, lint, types, Node tests and builds as CI. [The structure check](scripts/check-structure.ts) flags broken file links in the two contributor guides and source files over 1,000 lines. PR jobs have a one-minute timeout each. Run relevant Chrome suites locally.
- Run one Node test with `node --test tests/profile.test.ts` or all of them with `npm test`.
- Browser suites use Playwright's Chrome channel. Run `npm run build` after source edits, then a focused command such as `npm run test:map`. The tests read `dist` directly. `npm run test:browser` builds and runs all groups.
- For rendering changes check WebGL and the Canvas fallback. [Style order](src/styles/index.ts) is explicit so TypeScript imports can move without changing the cascade.
- Use [the extension guide](ARCHITECTURE.md) for units, time, save formats and ownership. The [screenshot gallery](docs/screenshots/README.md) helps identify a screen by appearance.

## Conventions

Keep simulation rules deterministic and independent of browser clocks, storage and rendering. Keep catalog indices and body IDs stable because checkpoints refer to them. Treat `dist/` as build output. The historical [Classic build](https://github.com/andreasmwenzel/apogee/releases/tag/classic) lives on GitHub Releases. Match the existing ES module and Preact style.

Use strict TypeScript and explicit relative `.ts` / `.tsx` imports. Use `import type` for types. Node runs erasable TypeScript directly. Keep JSX in Preact components built by Vite. Validate unknown data at file, message and storage boundaries. Narrow missing values with control flow or a checked invariant. Avoid `any`, type assertions, non-null assertions and compiler or lint suppressions.
