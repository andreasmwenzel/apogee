# Contributing to Apogee

A reproducible bug report, a clearer flight instruction or a small fix is a good first contribution. Read the [vision](VISION.md), then browse [open issues](https://github.com/andreasmwenzel/apogee/issues) and the [roadmap](ROADMAP.md). For a larger change, describe the flight or workflow you want to improve in an issue so others can weigh in early. Please [report security issues privately](SECURITY.md).

## Run your own copy

Fork Apogee on GitHub. Clone your fork, replacing YOUR-USERNAME below. Use Node.js 24 and npm.

```sh
git clone https://github.com/YOUR-USERNAME/apogee.git
cd apogee
git remote add upstream https://github.com/andreasmwenzel/apogee.git
git fetch upstream
git switch -c fix-workshop upstream/main
npm ci
npm run dev
```

Open the URL Vite prints in a separate browser profile so test flights cannot overwrite your saves. New pilots start in Career. Append `?mode=sandbox` to try all parts or `?mode=campaign` for training expeditions. The dev server also runs the multiplayer relay.

For changes to login, accounts or solar systems, run `npm run demo` instead. It builds both entry points and prints a login URL for a temporary pilot. See the [hosted development guide](docs/convex.md) for the separate shared deployment.

## Make a focused change

See [architecture](ARCHITECTURE.md) for flight units, clocks and saves. Follow the [pre-launch policy](AGENTS.md) for compatibility work. Test the effect a player would notice. For example, check that transferring fuel preserves the total across both ships.

- Keep simulation rules deterministic and independent of the browser clock, storage and rendering.
- Preserve existing fleets and designs. Keep catalog indices and body IDs stable. Test current-build round trips when changing persistence. Use the historical save harness only for tasks that require older saves.
- Include a regression test for a bug when practical. Leave generated builds, real player profiles, secrets and private invite links out of commits.
- For new assets or dependencies, record the source and license in [third-party notices](THIRD_PARTY.md) and include any required notices in the build.

## Check your work

Use the [structural flight harnesses](tests/harness/structure.md) to repeat a flight in Node or Chrome, compare power configurations, capture a specific frame or measure the cost of a rebuild.

Use Node 24 and `npm ci` at the repository root. `npm run fmt` formats changes, including Svelte files. `npm run lint` checks changed JavaScript, TypeScript and Svelte files. The [workflow](.github/workflows/pr.yml) runs on pull requests to `main`, pushes to `main` and manual dispatch.

If a pull request or push changes only `.md` files, CI checks Markdown formatting and repository structure, including guide links and npm commands. The other four required jobs appear as skipped. Mixed changes and manual runs use the full suite.

| Run                    | What it checks                                                                                                         |
| ---------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `npm run check`        | Formatting, lint, TypeScript, Svelte diagnostics, Convex types, Node tests and all builds.                             |
| `npm run test:svelte`  | Component tests in headless Chrome.                                                                                    |
| `npm run test:backend` | Node session handling and in-memory Convex tests.                                                                      |
| `npm run coverage`     | Both focused suites and their coverage thresholds.                                                                     |
| `npm run test:reports` | [Failure reports](docs/failure-reports.md) from the last build in Chrome, sent to a local stand-in for Sentry.         |
| `npm run test:hosted`  | Account switching, token renewal and live updates in Chrome against the last build and a disposable Convex deployment. |
| `npm run ci`           | All pull request checks in order, including a fresh build.                                                             |
| `npm run ci:release`   | CI plus the full game browser suite and [release rehearsal](docs/releases.md).                                         |

Use `npm run check:svelte` for component diagnostics. The game UI and web workspaces keep the checker on its supported TypeScript 6 dependency while the root compiler uses TypeScript 7. `npm run check:backend` typechecks the Convex functions. Root TypeScript checks the Node server. Run one Node test file with `node --test tests/checkpoint.test.ts`.

Open `coverage/index.html` or download the **hosted-coverage** artifact from the CI run. [Vitest](vitest.config.ts) enforces separate line and branch minimums for hosted Svelte components, Node server modules and Convex functions. The reports cover the focused suites only. Generated bindings, boot scripts and deployment config are excluded. The existing game tests and [isolated Convex integration tests](docs/convex.md) run separately. CI uses synthetic identities and requires no WorkOS, Convex or R2 credentials.

For browser changes, install Google Chrome and run the relevant suite after building, for example `npm run test:map`. Playwright uses the Chrome channel. Check both WebGL and the Canvas fallback for rendering changes. The full `npm run test:browser` command rebuilds first. For documentation alone, check the links and examples you changed.

## Test harnesses

### Flight balance

Keep physics tests focused on rules such as conservation, staging order, and deterministic replay. Treat flight outcomes as measurements until playtesting establishes a design requirement.

Run `npm run benchmark:balance --silent > before.json` before tuning. Repeat with `after.json` and run `diff -u before.json after.json`. The report covers vertical rehearsals, a scripted tier-three ascent, EVA, parachute landings and fin failure. A missed orbit or damaged landing is recorded for comparison. Run `npm test` separately to check the simulation rules.

### Shared flight

Run `npm run dev` and open Sandbox in an isolated browser profile. Build a rocket, return to the pad and choose **Multiplayer → Start shared flight**. Open **Multiplayer** again to copy the invite. Open it in a second profile on the same server. Each pilot can build and launch independently. For simultaneous ignition, open Multiplayer on each pad and select **Ready for group launch**. The host selects **Launch ready rockets** once at least two pilots are ready. The host controls time. Closing a tab removes its ship. Keep invite links private and keep the development server off the public internet.

Run `npm run test:cooperative` for the headless room, prediction and network trials. After building, run `npm run test:cooperative:browser` for the two-pilot Canvas and WebGL flow. Run `node tests/harness/launch/room.ts` to measure serialized server output for eight launches. Append `--packet` to print one uncompressed eight-pilot update sent to the host at tick 12. For repeatable network impairment and physics switches, see the [launch lab](tests/harness/launch/README.md).

### Other harnesses

For repeatable landings, glancing impacts and breakup, use the [crash chamber](tests/harness/chamber/README.md).

Harnesses in `tests/harness` look for problems that single test cases miss. Run them when a change touches their area. CI formats, lints and typechecks them with the rest of the code but never runs them.

| Run                       | Use it to answer                                                                                                                                                                     |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `npm run harness:replay`  | Did this change alter how ships fly? Flies the same missions with your working tree and its merge base on `main`, then reports the first difference. Pass another ref to compare it. |
| `npm run harness:saves`   | Only for historical compatibility work. Tests older revisions by default or accepts explicit refs. Excludes Campaign saves.                                                          |
| `npm run harness:clock`   | Does mission time stay exact over long play? Compares the Kahan clock and plain addition with the exact tick count. Pass `-- --start 10000 --years 1` to test a late window.         |
| `npm run harness:coast`   | How far do stepped rails orbits drift? Chains 5 s coast steps for simulated years and compares them with one closed-form coast.                                                      |
| `npm run harness:staging` | Does Space do what the staging panel shows? Tries every single move, then random sessions. Pass `-- --seed 2 --flights 10000` to search further.                                     |

Replay fails on changed commands, events and checkpoint fields, including additions. Inspect the first difference in each mission. To allow a deliberate new checkpoint field, use `npm run harness:replay -- --allow-new data.flight.finState`. Repeat the flag for each approved path. Changes to existing values still fail. Explain intended physics changes in the pull request. The missions live in [flights.ts](tests/harness/flights.ts). It also runs inside older revisions, so import only modules they have.

Agents and contributors should use these harnesses and improve them freely. Add missions and vehicles, tighten the rules, replace a weak harness or add a new one with its own `harness:` script. Break the game on purpose to check that a new harness notices. Keep harnesses typed and independent of CI. When one finds a bug, add a small regression test to `tests/*.test.ts`, which CI does run.

## Open a pull request

Pull requests to `main` must be up to date and pass all five checks. The [hosted solar systems plan](docs/solar-systems.md) links the Phase 1 issues.

Push your branch to your fork with `git push -u origin HEAD` and open a pull request against `andreasmwenzel/apogee` on `main`. Describe what changed for players, how to reproduce it and which checks passed. Include a screenshot for visible changes when useful. Mention any checks you could not run.

By submitting a contribution, you agree to license your original work under [GPL-3.0-only](LICENSE). Only contribute material you have the right to share.
