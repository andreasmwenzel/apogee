# Contributing to Apogee

A reproducible bug report, a clearer flight instruction or a small fix is a good first contribution. Browse [open issues](https://github.com/andreasmwenzel/apogee/issues) and the [roadmap](ROADMAP.md). For a larger change, describe the flight or workflow you want to improve in an issue so others can weigh in early. Please [report security issues privately](SECURITY.md).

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

## Make a focused change

See [architecture](ARCHITECTURE.md) for flight units, clocks and save compatibility. Test the effect a player would notice. For example, check that transferring fuel preserves the total across both ships.

- Keep simulation rules deterministic and independent of the browser clock, storage and rendering.
- Preserve existing fleets and designs. Keep catalog indices and body IDs stable. Test a previous save when changing persistence.
- Include a regression test for a bug when practical. Leave generated builds, real player profiles, secrets and private invite links out of commits.
- For new assets or dependencies, record the source and license in [third-party notices](THIRD_PARTY.md) and include any required notices in the build.

## Check your work

Use `npm run fmt` to format changes and `npm run lint` to check them. Run `npm run check` before submitting code. It runs the same formatting, lint, strict TypeScript, Node test and build checks as CI. Find focused browser suites in [package.json](package.json) and run one Node test file with a command such as `node --test tests/checkpoint.test.ts`.

For browser changes, install Google Chrome and run the relevant suite after building, for example `npm run test:map`. Playwright uses the Chrome channel. Check both WebGL and the Canvas fallback for rendering changes. The full `npm run test:browser` command rebuilds first. For documentation alone, check the links and examples you changed.

## Open a pull request

Push your branch to your fork with `git push -u origin HEAD` and open a pull request against `andreasmwenzel/apogee` on `main`. Describe what changed for players, how to reproduce it and which checks passed. Include a screenshot for visible changes when useful. Mention any checks you could not run.

By submitting a contribution, you agree to license your original work under [GPL-3.0-only](LICENSE). Only contribute material you have the right to share.
