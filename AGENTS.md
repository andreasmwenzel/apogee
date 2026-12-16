# Working on Apogee

Apogee is a browser spaceflight game. New vehicles start empty. Players decide what to build, which ship to fly and how much assistance to use. Preserve existing fleets and player-built designs when changing storage.

## Start here

Use Node 24 and `npm ci` in a fresh checkout. `npm run dev` serves Vite and the WebSocket relay. The default entry opens Career for a new pilot. Append `?mode=sandbox` for all parts or `?mode=campaign` for training expeditions. Use an isolated browser profile for playtests.

[The entry point](src/app.ts) connects the browser controllers. For a button, find its `a="..."` or `data-do` value in `src/ui`, then follow that string through [input handling](src/app/controls.ts) and `action()` in the entry point. Flight commands go through `send()` to [session dispatch](src/flight/session.ts). A flight can run in Node without importing the UI.

| Change                          | Start with                                                                                                                                     | Focused checks                                           |
| ------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------- |
| Parts, snapping, stages         | [catalog](src/vehicle/catalog.ts), [assembly](src/vehicle/assembly.ts), [sockets](src/vehicle/attachment.ts), [workshop](src/app/workshop.ts)  | `freeform.test.ts`, `test:assembly`                      |
| Flight physics or fuel          | [integration](src/flight/sim.ts), [propulsion](src/flight/propulsion.ts), [session](src/flight/session.ts)                                     | `sim.test.ts`, `framework.test.ts`, `test:flight`        |
| Worlds, sunlight or exploration | [bodies](src/world/system.ts), [ephemeris](src/world/ephemeris.ts), [Terra sites](src/world/terra.ts)                                          | `solar.test.ts`, `test:progress`                         |
| Career, saves or rewards        | [profile](src/app/profile.ts), [career](src/progress/career.ts), [event handling](src/app/flight-events.ts)                                    | `profile.test.ts`, `career.test.ts`, `test:progress`     |
| Ships, replay or fuel exchange  | [fleet controls](src/app/fleet-actions.ts), [registry](src/fleet/registry.ts), [rendezvous](src/fleet/rendezvous.ts)                           | `registry.test.ts`, `test:fleet`                         |
| Multiplayer                     | [rooms](src/app/rooms.ts), [browser client](src/fleet/client.ts), [relay](server/fleet.ts)                                                     | `fleet.test.ts`, `test:fleet`                            |
| Map camera or orbit display     | [navigation](src/app/navigation.ts), [camera](src/map/camera.ts), [drawing](src/map/draw.ts)                                                   | `map.test.ts`, `test:map`                                |
| Vehicle visuals or flight scene | [scene](src/render/scene.ts), [viewport](src/render/viewport.ts), [vehicle layer](src/render/vehicle-layer.ts), [meshes](src/render/rocket.ts) | `test:assembly`, `test:flight`                           |
| Moon missions and transfers     | [guidance](src/flight/expedition.ts), [routes](src/flight/routes.ts), [flight actions](src/app/flight-actions.ts)                              | `expedition.test.ts`, `test:mission`                     |
| Scored expeditions              | [campaign](src/campaign/index.ts) coordinates [ascent](src/ascent), [approach](src/approach) and [descent](src/descent)                        | `campaign.test.ts`, `contracts.test.ts`, `test:campaign` |

Before modeling a spacecraft or launch site, check the [art guide](art/README.md) for the Surveyor spacecraft and Meridian tower generators.

## Work from main

- Start a short-lived branch from current `origin/main`. In an assigned worktree keep its branch. Fetch before starting and rebase your own branch on `origin/main` before opening a PR. Keep unrelated edits intact.
- Use a small PR into `main` for one change. Include the behavior, checks run and any follow-up. Keep the trunk playable.
- When another agent is working nearby, agree on shared types and edit separate files. Pass explicit paths to writing commands if your checkout has unrelated changes. No command stages or commits files for you.

## Verify a change

- `npm run fmt` writes changed files. `npm run lint` checks changed code with type information. These commands use changes since the common ancestor with `origin/main`, including local commits, staged edits and untracked files. Offline fallbacks are local `main` and then `HEAD`.
- Scope any of the three commands with explicit paths (`npm run fmt -- src/flight/sim.ts`), `-- --staged` or `-- --all`. Staged mode refuses partially staged files. Use `npm run fmt -- --check` to inspect formatting or `npm run lint -- --fix` to apply safe lint fixes. `npm run fix` runs both tools in one pass.
- `npm run typecheck` checks the whole project. Run `npm run check` before handoff for the same formatting, lint, types, Node tests and builds as CI. PR jobs have a one-minute timeout each. Run relevant Chrome suites locally.
- Run one Node test with `node --test tests/profile.test.ts` or all of them with `npm test`.
- Browser suites use Playwright's Chrome channel. Run `npm run build` after source edits, then a focused command such as `npm run test:map`. The tests read `dist` directly. `npm run test:browser` builds and runs all groups.
- For rendering changes check WebGL and the Canvas fallback. [Style order](src/styles/index.ts) is explicit so TypeScript imports can move without changing the cascade.
- Use [the extension guide](ARCHITECTURE.md) for units, time, save formats and ownership. The [screenshot gallery](docs/screenshots/README.md) helps identify a screen by appearance.

## Conventions

Keep simulation rules deterministic and independent of browser clocks, storage and rendering. Keep catalog indices and body IDs stable because checkpoints refer to them. Treat `dist/` as build output. The historical [Classic build](https://github.com/andreasmwenzel/apogee/releases/tag/classic) lives on GitHub Releases. Match the existing ES module and Preact style.

Use strict TypeScript and explicit relative `.ts` / `.tsx` imports. Use `import type` for types. Node runs erasable TypeScript directly. Keep JSX in Preact components built by Vite. Validate unknown data at file, message and storage boundaries. Narrow missing values with control flow or a checked invariant. Avoid `any`, type assertions, non-null assertions and compiler or lint suppressions.
