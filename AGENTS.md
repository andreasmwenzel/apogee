# Apogee

New pilots start in Career with an empty vehicle. Let players choose the craft, parts and level of assistance. Preserve their fleets and designs.

- Use Node 24 and `npm ci`. Playtest in an isolated browser profile so test flights cannot overwrite saves.
- For the game, run `npm run dev` and edit [Svelte controls](src/ui/Hud.svelte). For accounts and solar systems, run `npm run demo` and edit [SvelteKit routes](web/src/routes). The demo uses a disposable database. `npm start` requires private hosted configuration.
- For UI changes, follow the [control guide](docs/design.md). Open `/design.html` with `npm run dev` to try the scalable Svelte controls.
- Keep flight deterministic and runnable in Node. See [architecture](ARCHITECTURE.md) for clocks, coordinates and save compatibility.
- For hosted solar systems, restores and the flight atlas, read the [glossary](GLOSSARY.md) and [Phase 1 plan](docs/solar-systems.md).
- For Convex changes, read the [development guide](docs/convex.md) and run `npm run test:convex`. Use the project MCP server for hosted dev inspection. Coordinate pushes to shared dev.
- Before modeling a spacecraft or launch site, check the [art guide](art/README.md).
- Run `npm run check` before handoff. Chrome suites read the last build in `dist/`. Run the relevant `test:*` suites after building. Cover WebGL and Canvas for rendering changes.
- Use `npm run ci` for the complete PR checks, including hosted coverage and isolated integration tests. See the [release guide](docs/releases.md) for local packaging.
- Fetch first. Keep the assigned worktree branch or branch from `origin/main`. Preserve unrelated edits, rebase on `origin/main` and open a focused PR.
