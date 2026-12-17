# Apogee

Apogee is a spaceflight sandbox where players design spacecraft, learn to fly them and grow a space program capable of exploring an entire solar system.

A new pilot starts Career with an empty Vehicle Assembly Building (VAB) and a collection of parts. Their first rocket might barely leave the ground. Their second might break apart during ascent. Eventually they reach orbit and discover that getting home is an engineering problem of its own.

We want players to know the satisfaction of doing something they once thought was beyond them. Years later, we want them to look at their solar system and recognize the history of their own decisions in it.

## Engineering is gameplay

A rocket becomes unstable as its tanks empty. The pilot checks where the center of mass moved, changes which tanks drain first and flies again. The same parts, assembled the same way, can behave differently because the player understood what went wrong.

That's the kind of realism we want. Players should be able to reason about a spacecraft using what they know about gravity, momentum, heat and structural loads. The instruments should help them test those ideas.

Before adding a new physical effect, ask what a player could observe, what decision it would change and how they could try a different solution. Choosing which tanks feed an engine passes that test. Making players run a pipe to every tank adds work to every build for little extra choice.

## Give pilots room to learn

Players should be able to fly a mission by hand, from the first ignition to the final approach to a docking port. Keep controls consistent through liftoff. Give pilots a clear view of what the next stage will do before they fire it.

Let players choose how much help they want. A new pilot might watch how guidance flies an ascent. An experienced one might automate a familiar climb to concentrate on a difficult rendezvous.

Make it quick to try again. A player who loses a wing should be able to see where it failed, return to the intact design in the VAB, change one part and fly again in seconds.

## Grow a space program

What players accomplish today should change the missions they can attempt tomorrow.

A lander left in orbit around Selene gives the next crew a choice. They can leave a heavy descent stage at home if they can rendezvous with the lander and refuel it. A failed attempt might give another crew a rescue mission.

That only works if the world persists. Ships keep moving when the pilot switches vehicles. Equipment stays where a crew left it. Players should be able to return months later and pick up a mission with their fleet, designs and discoveries intact.

In Career, research opens up new hardware. Players decide what to do with it. Keep an unrestricted sandbox available for anyone who wants to start with an ambitious design.

## Explore together

A player can run a whole space program alone. We also want friends to be able to visit each other's solar systems and fly separate spacecraft on the same mission. One player might design a station, another deliver a module and a third pilot the tug that puts it in place.

Everyone visiting a solar system shares its clock. The host controls time warp, so a long coast advances time for every ship and pilot in that system.

## One calendar, many independent clocks

Each solar system starts on the date its owner creates it. After that, every system advances at its own pace. One player can spend a week testing a launch vehicle while another flies through years of simulated time.

The calendar gives those separate histories something in common. On the same simulated date, systems with the same settings have the same planetary positions. A transfer window to Ares opens for everyone on that date, even if players reach it months apart in real life.

## The Global Flight Atlas

Pick a moment in that shared calendar. Imagine seeing the fleets of every participating space program at that instant. Which ships were circling Terra? How many were on the surface of Selene? How far had the earliest expeditions traveled?

Now advance the clock through the Ares transfer window. A few spacecraft leave Terra, then a whole wave sets out along similar paths. Follow them across interplanetary space and watch where they end up.

Or follow one program through its shared flight log. Find the first vehicle that made orbit and see how its design changed over successive flights. Watch a station grow, one delivery at a time.

We want to start preserving that history early. As we build hosted flight records, we need to be able to reconstruct which spacecraft existed at a given simulated time, where they were and what they were doing. That includes ships whose flights have since ended. A save containing only today's fleet would lose those earlier skies.

We can decide later when to announce the Atlas and how to present it. Tell players up front what history we retain. Keep public trajectories anonymous by default. Let pilots choose separately whether to take public credit and whether to share a full, read-only replay.

## How we develop Apogee

Build one playable improvement at a time. Work directly with the developer on the VAB, flight instruments and mission planning tools. Fly a real mission together and use what happens to decide what to change next. Revisit those decisions as players gain new capabilities.

Keep the simulation deterministic and save useful test flights so we can repeat them as the game grows.

Use the [roadmap](ROADMAP.md) to choose the next pass and the [architecture guide](ARCHITECTURE.md) to see how it fits the game.
