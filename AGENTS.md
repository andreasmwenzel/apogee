# Apogee

**Release status — pre-launch.** Save formats may change. Keep saving and restoring the current build working. Skip backward compatibility work, migrations and testing historical saves unless the task specifically requires them. Never delete player data to accommodate a format change. Revisit this policy before public launch.

**Hosted-first.** Design new features for signed-in players. Keep the standalone build working where practical, but don’t add complexity or compromise architecture to support it. Standalone distribution may end before launch.

Start with the [design principles](VISION.md) and [roadmap](ROADMAP.md). Follow the topic links in the vision as needed.

New pilots start in Career with an empty vehicle. Let players choose the craft, parts and level of assistance. Preserve their fleets and designs.

- This repository is public. Keep personal details, private hostnames, network addresses, credentials and identifying logs out of commits, research reports and PRs.
- Use Node 24 and `npm ci`. Playtest in an isolated browser profile so test flights cannot overwrite saves.
- For the game, run `npm run dev` and edit [Svelte controls](src/ui/Hud.svelte). For accounts and solar systems, run `npm run demo` and edit [SvelteKit routes](web/src/routes). The demo uses a disposable database. `npm start` requires private hosted configuration.
- For UI changes, follow the [design guide](docs/design.md) and look at the [flight](docs/design/flight.png) or [VAB](docs/design/vab.png) reference. Use `/design.html` to try controls and scaling. Judge layout in the game.
- For part definitions, start with the [part catalogue](src/vehicle/catalog/README.md).
- For agent-built craft and large flight experiments, start with [composable blueprints](docs/scripted-assembly.md) and the [scenario guide](tests/harness/scenarios/README.md). Reuse one setup for headless tests, flight and recording.
- Before adding game logic, check [where a new feature belongs](ARCHITECTURE.md#where-a-new-feature-belongs). Use the [HUD benchmark](docs/hud-benchmark.md) before sharing calculations across views.
- Keep flight deterministic and runnable in Node. See [architecture](ARCHITECTURE.md) for clocks, coordinates and current save behavior.
- For changes to heating, part loss or flight performance, run or extend the [structural flight harnesses](tests/harness/structure.md). Use the Node runner for physics and Chrome for visible readings and screenshots.
- For hosted solar systems, restores and the flight atlas, read the [glossary](GLOSSARY.md) and [Phase 1 plan](docs/solar-systems.md).
- For Convex changes, read the [development guide](docs/convex.md) and run `npm run test:convex`. Use the project MCP server for hosted dev inspection. Coordinate pushes to shared dev.
- Before modeling a spacecraft or launch site, check the [art guide](art/README.md).
- Run `npm run check` before handoff. Chrome suites read the last build in `dist/`. Run the relevant `test:*` suites after building. Cover WebGL and Canvas for rendering changes.
- Use the [test harnesses](CONTRIBUTING.md#test-harnesses) when you touch flight, saves or staging. Extend or replace them as you see fit. If you build a useful test bed for a task, add it to `tests/harness` instead of discarding it.
- Use `npm run ci` for the complete PR checks, including hosted coverage and isolated integration tests. See the [release guide](docs/releases.md) for local packaging.
- Fetch first. Keep the assigned worktree branch or branch from `origin/main`. Preserve unrelated edits, rebase on `origin/main` and open a focused PR.
- For large changes, comment `@coderabbitai review` once the PR is ready. If CodeRabbit reports a review limit, comment `@greptileai` instead and cancel the CodeRabbit review: drop any scheduled retry and don't request it again for the same commits. Skip both for small changes.
- When you mention a GitHub issue or PR, link it inline, such as [#23](https://github.com/andreasmwenzel/apogee/issues/23).
