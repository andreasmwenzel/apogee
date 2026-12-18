# Reusing a spacecraft across experiments

Measured at `8f93eb7` on 2026-12-18 with Node 24. See the [scenario guide](../tests/harness/scenarios/README.md) for setup.

The entry vehicle changed from catalogue array indices to named subassemblies. Comparing the old and new designs through the flight compiler gave identical stage data for all 13 stages (25 axial nodes). The seven scenarios also passed a blueprint round trip for all 50 actor designs. This checks what the VAB can import. It excludes the station's passive modules, which have their own connection graph.

To check that a new experiment needs no station-specific controls, the pair scenario places two Quartet rockets in formation and stages both from one host command.

```sh
node tests/harness/scenarios/measure.ts pair --ticks 120 --trigger 20
```

Two runs each produced eight boosters, 20 updates and 29,077 bytes of serialized JSON for one recipient. Room stepping took 0.26–0.31 ms at p95, excluding publication. This short functional check does not measure link latency, rendering cost or sustained server capacity.

![Two Quartet spacecraft after staging](station-crossing/pair.webp)
