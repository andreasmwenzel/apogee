# Persistent solar systems and cooperative missions

Ships keep moving when the pilot switches vehicles. Equipment stays where a crew left it. Players should be able to return months later and pick up a mission with their fleet, designs and discoveries intact.

## Explore together

A player can run a whole space program alone. We also want friends to be able to visit each other's solar systems and fly separate spacecraft on the same mission. One player might design a station, another deliver a module and a third pilot the tug that puts it in place.

Design for one cooperative mission. Pilots can coordinate privately with a friend or use system chat to reach the whole crew. Keep notifications quiet so messages never steal flight controls. Make the shared flight plan, current rate and reason for a warp stop visible to everyone.

Everyone visiting a solar system shares its clock. The system's [play style](#play-styles) decides who controls time warp. A long coast advances time for every ship and pilot in that system.

## A flight worth coordinating

Two friends build different rockets and agree on an orbit. The first launches a fuel-hungry vehicle. The tanker pilot watches it climb, judges when to launch and catches up. Both see the same encounter, but the pilot lining up the ports needs different information from the one holding the receiving ship steady. Either can call off the approach.

Make it easy to follow the other spacecraft without giving up control of your own. Show separation, closing speed, relative direction and the next opportunity to intercept. Pilots should understand why a flyby missed, why a bump changed their orbit and what they can do to recover.

Once connected, the craft should respond to their combined mass and changing fuel distribution. Make control authority visible. A pilot could hold attitude while a partner manages transfer, checks reserves and plans departure. Test that division of work with players before choosing permanent roles. Both pilots should know which tanks are connected and how much propellant each will have after separation.

A successful mission ends with both ships safely home. The same capabilities should let crews rescue a stranded ship, assemble a station or send a lander down while a friend stays in orbit. A dropped connection should be recoverable without the rest of the crew losing the mission.

## Play styles

Choose **Personal** or **Shared** when creating a solar system. Either works with Career or Sandbox. The key question is whether other pilots should be able to fly without you.

|                  | Personal                                      | Shared                                         |
| ---------------- | --------------------------------------------- | ---------------------------------------------- |
| Who can join     | Guests you approve while playing              | Friends of the creator                         |
| When you leave   | All flights pause                             | Other pilots keep flying                       |
| Nobody connected | Time stops                                    | Time continues with ships on rails             |
| Time warp        | You                                           | Warp holder raises it, anyone can return to 1× |
| Revert           | You, for the whole system                     | Nobody                                         |
| Simulation       | Your browser alone, game server during visits | Game server with offline catch-up              |

**Friends** opens beside the pilot menu in the picker and in the game. Use **Add friend** to exchange codes and confirm the pilot name. Accepting a friend request lets that pilot enter your Shared systems. Friend requests expire after 30 days. Invitations and requests to join expire after 10 minutes. The database checks expiry on use and removes expired requests daily.

**Allow join requests** is off by default. Turn it on in Friends while playing a Personal system. A friend can then choose **Ask to join** from your actions menu, or you can **Invite** them to join directly. Your browser continues running the system until a visit starts. Turning it off cancels pending invitations and requests without interrupting guests. The owner can turn it back on at any time. Shared systems do not have this setting.

The guest confirms a request inside Friends and can close the panel to keep flying. A brief notice under the flight toolbar signals a new request, an invitation or an approval. The badge remains after the notice fades. Either pilot can cancel an outstanding invitation, and the guest can cancel an unanswered request. After approval, the guest has 45 seconds to choose **Join now**. A missed window leaves the pilot in their current system. They can ask again. Travel checks that the current ship is safe to leave and saves the current Personal system.

### Leaving a flight

In every play style, a pilot can leave a ship only when it is safe to leave: in a stable orbit, landed or docked, with the engines off. Leaving includes returning to Assembly, opening Fleet and switching to another ship. When the ship is not safe to leave, the controls say why instead of offering to leave. Pilots also cannot leave during an unfinished interaction with another pilot, such as a docking capture or a fuel transfer.

A disconnect is not a choice, so it can leave a ship in any state. What happens next depends on the play style.

### Personal

When you fly alone, the browser runs the simulation. Closing the browser freezes the whole system. The pilot returns to a paused flight at the moment they left.

**Revert to launch** returns to the pad just before the current launch. **Revert to segment start** returns to the first instant of control, before the ship advances. Switching ships or boarding from Fleet starts a new segment and clears the launch option. Reloading an interrupted flight keeps the same targets. Every revert moves the clock and all ships together.

#### Hosting a visit

When you accept the first request, the guest sees **Joining…**. Keep flying, even during a burn. The server catches up to your controls and compares several flight ticks with your browser before taking over. If they disagree, your browser keeps flying. After three retries, both pilots can try again. The owner keeps the same fleet, system clock and revert targets. The server runs the simulation while the host is connected and stops when the host disconnects, freezing every guest flight with it.

A disconnected guest’s ship keeps flying at its current throttle. The host can take control. After the last guest leaves, the browser proves it can simulate the remaining ships, including anyone still under thrust. If it falls behind, the server keeps flying and tries again later. The pilot stays at the controls throughout. Safe departure rules apply when leaving a ship.

Only the host can revert. Revert restores a system snapshot for everyone. Before it does, the host sees a clear warning naming every other pilot and ship whose flight the rewind will undo.

### Shared

Every friend of the creator has flying rights. Nobody owns the clock and nobody can revert.

The first pilot to connect becomes the **warp holder**. When they leave, the longest-connected pilot takes over. The warp holder can pass the role to another connected pilot. Any pilot can drop warp to 1× at any time. Only the warp holder raises it again. The same warp checks as today stop acceleration for maneuvers, thrust, atmospheric flight, close approaches and changes of primary.

When a pilot disconnects, their ship keeps flying at its current throttle. Another pilot can take over only with flight permission. Otherwise the ship flies on unattended.

When everyone has left, system time continues but nothing is actively simulated. Parked ships are recalculated on rails when someone returns. Ships that are not safe to leave get up to two more minutes of full simulation. If one is still unsafe after that, cut its throttle and continue it on rails or free flight. A path that hits the ground marks the ship as lost when that time is reached. Collisions between parked ships are only checked once simulation resumes. A collision that happens then would have happened anyway. A near miss in between favors the player.

### Future exploration · Hardcore

A future option. Everything runs at 1× all the time on a dedicated server. A pilot can start a 30-minute burn and log back in when it ends. Two questions are open:

- Who can take over a ship. Hardcore may allow only the pilot who launched a capsule to fly it.
- How long the server keeps simulating. It could run until every ship is safe to leave, then shut down idle or abandoned systems.

## One calendar, many independent clocks

Each solar system starts on the date its owner creates it. After that, every system advances at its own pace. Personal systems stop when their owner leaves. Shared systems keep going. One player can spend a week testing a launch vehicle while another flies through years of simulated time.

Universe time is the synchronized calendar for the Atlas. Warping a system changes which date its pilots have reached without advancing any other system. The calendar gives those separate histories something in common. On the same simulated date, systems with the same settings have the same planetary positions. A transfer window to Ares opens for everyone on that date, even if players reach it months apart in real life.

See the [hosted solar systems plan](../solar-systems.md) for current work and the [Global Flight Atlas](atlas.md) for how we could view those histories together.

[Back to the Apogee vision](../../VISION.md)
