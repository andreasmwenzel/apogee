# Station crossing

18 December 2026 · `bb619c4` · Node 24 and Chrome · [Run the playtest](../tests/harness/station/README.md)

Can a pilot change the outcome of an encounter in a crowded debris field? The room starts with eight ships and 192 empty tank and engine assemblies. Their centre moves towards the formation at 12 m/s. At that speed a pilot has about 25 seconds before crossing the centre of the field. The launch positions and spin use a fixed seed.

In a hands-off run, the first wing pilot was hit at tick 366 and P1 at tick 914 (15.23 s). Translating with K between ticks 200 and 800 delayed P1’s first strike to tick 1599 (26.65 s). The opposite command led to a hit at tick 898 (14.97 s). The automated test checks steering through the first encounter. These are three deterministic trajectories, not survival odds.

A separate browser run through the private HTTPS endpoint showed eight crew and received the 192 initial fragment updates by tick 204. The server acknowledged both the press and release of K. The captures show the approach, first impacts and passage through the centre in the normal game camera.

![Formation approaching the field](station-crossing/view-3.webp)

![A wing pilot takes a hit](station-crossing/view-12.webp)

![Flying through the centre](station-crossing/view-25.webp)

The browser and server ran on the same machine. This verifies the private route and controls. It does not measure internet latency or eight-client throughput. Seven pilots run scripted commands on the server. The scenario begins after the breakup and omits fragment-to-fragment strikes. No atmospheric forecasts are needed at this altitude.
