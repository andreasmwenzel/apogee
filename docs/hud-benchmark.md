# When to recalculate a HUD value

[Issue 30](https://github.com/andreasmwenzel/apogee/issues/30) records the measurements and the decision. Keep the orbit lookup in TypeScript. Use local Svelte derivations for the catalogue, design and launch body. Revisit a shared prediction cache if profiling shows that callers spend substantial time asking the same question at the same sample.

## Repeat the comparison

Use Node 24, `npm ci` and Google Chrome. Run `npm run build` for each revision and copy each standalone `dist/Apogee.html` to a separate file. Run the [benchmark](../scripts/benchmark-hud.ts) from the checkout that contains it. Without arguments it measures the current build.

```sh
node scripts/benchmark-hud.ts /tmp/{A,B,C,B,C,A,C,A,B}.html
```

The command uses Bash brace expansion. Use the same host and browser for every file. Stop other browser suites first. Each run opens an isolated offline page at 1280 by 800 with reduced motion and Canvas. The driver assembles the reference stack through the controls. It warms each action for 24 frames and measures 120 more.

- Switch between the tank and pod categories without replacing the design.
- Open the map at 1× time, then inspect a world and Meridian. Advance the frame clock by 110 ms per refresh. The camera can skip work while the HUD still publishes.
- Restore a circular parking orbit and advance 17 ms per frame with the map closed.
- Pause on the map. Change the focused prograde input before each 17 ms frame.

Each row reports the file, action, median and 95th percentile in milliseconds, then the count above 16.67 ms. The timer covers synchronous input handling and game work through the draw call. It excludes compositor presentation. The benchmark checks final HUD text and selection across files. It fails if the input loses focus or Chrome reports an error. Keep elapsed time out of CI assertions.

## Variants

- A uses commit `dc4ca77`. The inspector sampled every track and the workshop read the entire display frame.
- B uses the selected track lookup in this change. In `Chart.svelte`, iterate over `s.traffic` directly. In `Assembly.svelte`, keep one component-local record with `config`, `body`, `stats` and `nodes`. On each frame, compare the design and launch body references. Replace the record with fresh `draftPerformance` and `spine` results when either reference changes. Read the fields through derived values. Discard this experimental cache after measuring.
- C uses the local Svelte derivations in this change. The component owns their lifetime. A body change leaves the part tree alone.

For a larger catalogue, insert the following additional entries after `...definitions,` in `createTraffic` in each temporary build. Pass `--map-only` before the filenames to run the two map cases separately from the default catalogue. Keep the same IDs and phases across variants. The extra tracks exercise selection and menu updates, not the cost of solving more complex physics.

```ts
...Array.from({ length: 240 }, (_, i) => ({
  ...definitions[i % definitions.length],
  id: 'extra-' + i,
  phase: i / 240,
})),
```

## Results on Chrome 159 with an Intel i9-9900

Each cell gives the median of three run medians and the median of three run p95 values in milliseconds. All nine runs agreed on the final HUD output for each case.

| Action               |           A |           B |           C |
| -------------------- | ----------: | ----------: | ----------: |
| Workshop             |   3.0 / 3.9 |   2.7 / 3.8 |   2.8 / 4.0 |
| World, 18 tracks     |   0.2 / 0.2 |   0.1 / 0.2 |   0.1 / 0.2 |
| Meridian, 18 tracks  |   0.2 / 0.3 |   0.1 / 0.2 |   0.1 / 0.2 |
| Flight               |   1.1 / 2.2 |   1.1 / 2.4 |   1.1 / 2.2 |
| Burn edit            | 11.0 / 12.4 | 11.1 / 12.6 | 11.0 / 11.5 |
| World, 258 tracks    |   0.6 / 0.8 |   0.1 / 0.2 |   0.1 / 0.2 |
| Meridian, 258 tracks |   0.6 / 0.9 |   0.2 / 0.3 |   0.1 / 0.2 |

Only burn edits exceeded the frame budget. A and C each exceeded it 9 times in 360 edits. B exceeded it 12 times. One C workshop run reached 6.9 ms at p95. The other two reached 3.5 and 4.0 ms. Investigate a repeatable p95 increase above both 10% and 0.5 ms or more frames over budget.

Selecting one track accounts for most of the improvement at 258 tracks. At 18 tracks the differences approach the timer resolution of 0.1 ms. C avoids the explicit cache in B. The [component tests](../tests/hud.svelte.spec.ts) check recalculation counts independently of timings.
