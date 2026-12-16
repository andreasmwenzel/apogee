# Apogee

New pilots start in Career with an empty vehicle. Let players choose the craft, parts and level of assistance. Preserve their fleets and designs.

- Use Node 24 and `npm ci`. Playtest in an isolated browser profile so test flights cannot overwrite saves.
- Keep flight deterministic and runnable in Node. See [architecture](ARCHITECTURE.md) for clocks, coordinates and save compatibility.
- Before modeling a spacecraft or launch site, check the [art guide](art/README.md).
- Run `npm run check` before handoff. Chrome suites read the last build in `dist/`. Run the relevant `test:*` suites after building. Cover WebGL and Canvas for rendering changes.
- Fetch first. Keep the assigned worktree branch or branch from `origin/main`. Preserve unrelated edits, rebase on `origin/main` and open a focused PR.
