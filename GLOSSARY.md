# Apogee

This glossary is a living document that gives players, developers and agents a shared vocabulary for Apogee. As the game evolves, recommend additions, revisions or removals to the user and explain why. Wait for their agreement before changing the glossary.

These terms describe the [proposed hosted solar systems and global flight atlas](docs/solar-systems.md). The [flight guide](README.md#fly-together) describes what players can do today.

## Solar systems and players

**Player account** — A player's persistent identity across devices and hosted sessions. One player can host a solar system and fly as a guest in others.

**Administrator** — The player who can invite new people into the private game. Hosting a solar system does not grant this role.

**Friends list** — The players someone has connected with in Apogee and can invite to fly.

**Solar system** — Each player gets a persistent solar system with its own clock, fleet, crew and history. Terra and Selene are bodies within it.

**Play style** — A solar system is either **Personal** or **Shared**. This choice is independent of the game mode, Career or Sandbox. See [play styles](docs/vision/multiplayer.md#play-styles).

**Personal** — The owner controls time warp and reverts. The system pauses when the owner leaves, even with guests present.

**Friends** — Two signed-in pilots become friends when one sends a request using a friend code and the other accepts. Only friends can request a visit, receive a flight invitation or enter the creator's Shared systems.

**Allow join requests** — A Personal setting the owner can change in Friends at any time. Friends can request a visit while the owner plays. The owner accepts or declines each request. Turning this off closes pending requests and keeps current guests connected.

**Hosted session** — A visit to a Personal system. The owner is the **host** and the visitors are **guests**. Hosting is temporary and does not change the play style.

**Shared** — Friends can fly independently of the creator. The system clock continues while everyone is away. Nobody can revert.

**Warp holder** — The pilot who can raise time warp in a Shared system. The first pilot to connect holds it until they cede it or leave.

**Builder** — The player who created a craft in this solar system. A **pilot** is a player who has flown it. One craft can have several pilots over its lifetime.

**Control unit** — A command pod or remote control module through which a pilot flies a spacecraft. A separated stage needs a working control unit of its own for independent flight.

**Flight permission** — A player's authorization to pilot a specific control unit. Builders automatically receive permission for every control unit on a ship they build.

**Takeover** — Taking control of a ship whose pilot has disconnected. The returning pilot reclaims it through a handoff.

**Docking** — Joining two ships into one combined craft. **Separation** splits a craft into independent spacecraft, whether by undocking or decoupling.

**Port lock** — A restriction the host places on a specific docking port to prevent a visiting pilot from undocking there.

**Flight** — One spacecraft's journey. Several players can fly separate ships on the same **mission**, a shared goal such as a rescue.

**Vehicle Assembly Building (VAB)** — The workshop where a player builds and revises a vehicle.

**Draft** — The vehicle currently being edited in the VAB, including loose parts. A draft can be ready to fly while the player is still working on it.

**Blueprint** — A reusable vehicle design in a player's collection, grouped by its source solar system. Building a copy creates another ship with its own control units and history.

## Time and history

**Real time** — When someone played, according to the calendar outside the game.

**Universe time** — The synchronized date scale used across solar systems for ephemerides and the Atlas. Equal dates mean equal instants on this scale even if pilots reach them on different real days.

**System time** — The simulated date and time shared by everyone in the same solar system. **Time warp** speeds up this clock.

**Epoch** — The system time that corresponds to zero on a particular flight’s mission clock.

**Mission time** — The elapsed time on one flight's clock. Two ships on the same mission can have different mission times.

**System snapshot** — The state of an entire solar system at one instant, including every ship. A flight checkpoint covers a single flight.

**Restore** — Returning the whole solar system to the state captured in a snapshot. This changes live play for everyone in that system.

**Segment** — Part of a flight that begins when a pilot takes control of a ship: at launch, on switching ships or on resuming from Fleet.

**Revert** — Restoring the whole system to the pad before launch or to the start of the current segment. A reload keeps both available targets. Taking control from Fleet or switching ships replaces the segment target and clears the launch target.

**Safe to leave** — A ship in a stable orbit, landed or docked, with its engines off. Pilots can only leave a flight from this state.

## Flight history

**Global flight atlas** — A historical view of flights across solar systems, aligned by universe time.

**Trajectory** — The path a craft took through space over time.

**Flight log** — The record of what happened during a flight, including who piloted the craft.

**Attribution** — Public credit for a pilot's contribution to a flight. A pilot can appear anonymously in a shared replay while remaining in the host's flight log.

**Replay** — A read-only view of a recorded flight. The viewer can rewind or fast-forward without changing live play.
