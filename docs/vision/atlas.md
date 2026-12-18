# The Global Flight Atlas

Pick a moment in the [shared calendar](multiplayer.md#one-calendar-many-independent-clocks). Imagine seeing the fleets of every participating space program at that instant. Which ships were circling Terra? How many were on the surface of Selene? How far had the earliest expeditions traveled?

Now advance the clock through a transfer window to Ares. A few spacecraft leave Terra, then a whole wave sets out along similar paths. Follow them across interplanetary space and watch where they end up.

Or follow one program through its shared flight log. Find the first vehicle that made orbit and see how its design changed over successive flights. Watch a station grow, one delivery at a time.

## What to preserve now

As we build hosted flight records, we need to be able to reconstruct which spacecraft existed at a given simulated time, where they were and what they were doing. That includes ships whose flights have since ended. Record the system, epoch and elapsed simulation time so flights played months apart can appear together at the same universe time. Leave gaps where a system has no recorded history.

A station can make history without ever ending its flight. A crew might share the first docking, an expedition between two ports or a rescue that involved several vehicles. Each can have a start and end while the station keeps orbiting. Revisiting an earlier moment starts a separate branch.

Debug flights stay off the record. Pilots can inspect telemetry without changing the status of a flight. Distinguish a pilot’s own report from an independently confirmed event, and keep local recordings private unless the pilot chooses to share them.

## What players share

We can decide later when to announce the Atlas and how to present it. Tell players up front what history we retain. Keep public trajectories anonymous by default. Let pilots choose separately whether to take public credit and whether to share a full, read-only replay.

See the [glossary](../../GLOSSARY.md) for the differences between system time, mission time and real time.

[Back to the Apogee vision](../../VISION.md)
