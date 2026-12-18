# Station crossing

18 December 2026 · `bb619c4` · Node 24 and Chrome · [Run the playtest](../tests/harness/station/README.md)

Can a pilot change the outcome of an encounter in a crowded debris field? The room starts with eight ships and 192 empty tank and engine assemblies. Their centre moves towards the formation at 12 m/s. At that speed a pilot has about 25 seconds before crossing the centre of the field. The launch positions and spin use a fixed seed.

In a hands-off run, the first wing pilot was hit at tick 366 and P1 at tick 914 (15.23 s). Translating with K between ticks 200 and 800 delayed P1’s first strike to tick 1599 (26.65 s). The opposite command led to a hit at tick 898 (14.97 s). The automated test checks steering through the first encounter. These are three deterministic trajectories, not survival odds.

A separate browser run through the private HTTPS endpoint showed eight crew and received the 192 initial fragment updates by tick 204. The server acknowledged both the press and release of K. The captures show the approach, first impacts and passage through the centre in the normal game camera.

![Formation approaching the field](station-crossing/view-3.webp)

![A wing pilot takes a hit](station-crossing/view-12.webp)

![Flying through the centre](station-crossing/view-25.webp)

The browser and server ran on the same machine. This verifies the private route and controls. It does not measure internet latency or eight-client throughput. Seven pilots run scripted commands on the server. The scenario begins after the breakup and omits fragment-to-fragment strikes. No atmospheric forecasts are needed at this altitude.

## Three-ring impact revision

At `dc2dd60` the 192 pieces start in three ring formations. The incoming tanks struck on ticks 217, 333 and 457. Shifting the first tank 100 metres sideways prevented its burst and left that ring undisturbed. The contact test checks the momentum change across each impulse on all three axes.

P1 now has eight Surge blocks and a 510 kN engine. With these new initial conditions the coasting ship was hit at 21.70 seconds. Translating with K from ticks 200 through 799 led to a hit at 19.88 seconds and I led to one at 15.38 seconds. Timing depends on the route. These results supersede the earlier example for playtesting.

![Three station rings](station-crossing/strike-112.webp)
![First impact](station-crossing/strike-226.webp)
![Final incoming tank](station-crossing/strike-468.webp)
![Dispersing station](station-crossing/strike-660.webp)

## Tracking fragments

At `bc703f2`, pressing M and selecting Debris frames a 380 m neighbourhood around the pilot. One Chrome run selected fragment 58 and verified its identity in the inspector. Only the selection gets a projected orbit. This is a two-body approximation and cannot predict a subsequent strike or engine burn.

![Tracking one station fragment](station-crossing/track.webp)
