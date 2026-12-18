# Reusable flight experiments

Start with [pair in the catalogue](catalog.ts). It launches two copies of [Quartet](../../../scripts/four-boosters.ts) and stages both with a single host command. Each setup runs once per room. Use the same setup for Node, the private playtest and recording.

## Run a scenario

From the repository root with Node 24 and dependencies installed, run these commands.

```sh
node tests/harness/scenarios/measure.ts pair --ticks 120 --trigger 20
node tests/harness/scenarios/measure.ts entry --export target > Entry.json
npm run build
node tests/harness/station/server.ts 4799
```

Open the standalone server on loopback port 4799 in an isolated profile. Pick an experiment from the menu. The first actor is the human host. Other actors use server-side flight sessions without extra sockets. Reloading creates a new room. Keep the playtest private.

With the server running, record a flight from a second terminal.

```sh
node tests/harness/scenarios/record.ts pair --seconds 8 --trigger 2
node tests/harness/scenarios/record.ts descent --follow 8 --seconds 22 --trigger 15 --canvas
```

Captures go to `test-results/scenarios/<id>/`. Use `--out` to keep runs separate. Recording uses a disposable Chrome profile. Timing is in simulated seconds after the flight controls appear, sampled from received updates. Use the Node runner for exact ticks.

## Add an experiment

1. Construct complete ships with [named subassemblies](../../../docs/scripted-assembly.md). Keep design generation independent of the room so the VAB can import it.
2. Write a [Setup](run.ts) and register its ID, title and function in [catalog.ts](catalog.ts). The menu, route, headless runner and recorder all read this list. No server, protocol or Svelte edits are needed.
3. Spawn each actor once with a unique name, a design and a [placement](placement.ts). Positions use metres and velocities use metres per second. All these placements share a daylight rotation. Circular orbits solve the requested radius and tangent velocity. Formation offsets share a reference frame and allow a closing speed.
4. Use `run.at(tick, callback)` for a future integer physics tick, `run.eachTick` for continuous checks and `run.send(actor, 'stage')` for flight commands. Scheduled callbacks run in registration order after contact, before continuous checks, once per tick even during warp. Use `run.action` for a single host trigger. Keep mutable state inside the setup.
5. Add a deterministic assertion to [the scenario tests](../../scenarios.test.ts). Measure several trials before drawing performance conclusions. Record the commit, variant, assumptions and outcomes in a dated research note.

The Node runner reports room step p95 excluding publication, total serialized JSON bytes for one recipient and the final field size. The field includes attached modules and unexpired effects. A trigger at tick zero runs before stepping. Later triggers run after the specified tick. Browser intervals include rendering and local load. Neither measurement establishes network latency.

## Choose the right representation

A ship recipe produces a normal launchable design with the game's existing limits. A [passive assembly](connections.ts) connects named modules to a carrier. Combine sections as arrays, bind parents by name and resolve once. Missing parents, cycles and duplicate names fail before flight. See the [ring recipe](../station/breakup.ts) and [release experiment](../station/station.ts). Fixed mounts and simplified fragments cannot establish how a single giant flexible craft would fly. Keep special collision fixtures confined to the harness.
