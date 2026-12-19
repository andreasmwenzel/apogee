# Apogee

Build a rocket from an empty assembly bay, fly it into orbit and bring the crew home. Apogee is a browser spaceflight game with a persistent fleet, a fictional solar system and a multiplayer relay for flying alongside friends.

[![An Apogee rocket lifting off from Meridian](docs/screenshots/13-ignition.jpg)](docs/screenshots/README.md)

[Flight guide](#start-a-space-program) · [Controls](#controls) · [Screenshot gallery](docs/screenshots/README.md) · [Contribute](CONTRIBUTING.md) · [Roadmap](ROADMAP.md)

## Quick start

Install Node.js 24, then run the following in a terminal.

```sh
git clone https://github.com/andreasmwenzel/apogee.git
cd apogee
npm ci
npm run dev
```

Open the local URL printed by Vite. Start in **Career** to unlock parts, append `?mode=sandbox` for all parts or use `?mode=campaign` for training expeditions. You can also [build an offline copy](#fly-offline) or [host a multiplayer game](#fly-together).

New contributors can start with the [setup and PR guide](CONTRIBUTING.md) and the [architecture notes](ARCHITECTURE.md). Please [report vulnerabilities privately](SECURITY.md).

## Start a space program

In hosted play, sign in to select a solar system or choose **New solar system**. Drag the rocket to preview your system color. New vehicles start with that trim. Use the swatches below the parts list to repaint a craft. Career adds a color at each research tier, and Sandbox opens all eight. The pilot menu in the upper right lets you leave the system or change your interface theme in **Account & preferences**.

New pilots start in **Career** with an empty assembly bay and ten catalog entries. Drag a command module, tank or engine anywhere in the bay to start a vehicle. Snap parts onto the ends or between sections, or drop onto a matching part to replace it. Drag a section or click once to pick it up and again to place it. Everything below the selected joint travels with it. Move the top part to reposition the whole vehicle. The view stays fixed as you build. You can take any draft to the launchpad. The staging panel shows what prevents liftoff. Press **0** or use **Reset camera** to fit the stack in the bay. Line up the orange and green connectors to attach a section, or hold Shift to keep it loose. Loose sections stay in the bay when you launch. Right-click or tap an installed part and choose **Remove** to take it out with its mounts. To remove a whole section, pick it up and press Delete or drop it on the catalog. Esc cancels and Undo restores a removal. Drag empty space to rotate the view.

Build one central stack with a command module at the nose. Consecutive tanks share fuel with the engine below them. Each new tank and engine section adds a stage, fired from the bottom up. Choose any engine for each stage and fit an inline separator between stages. Mount fins and equipment on individual tanks. The lowest stage can carry one set of boosters or side tanks with their own engines. Each booster card describes one booster. Press **X** to cycle between 1×, 2× and 4× symmetry. Fins and radial parachutes start in pairs. While holding a part, press **X** to change the preview or **C** to cycle through 15°, 5° and free placement around the hull. When you point at a side tank or booster, **Linked** shows how many copies will receive the fin or equipment. Each copy carries its fittings away at separation.

Start with a single powered stage. A Scout, T-9, Kite and flight recorder can earn the first research unlock on Terra. At tier 2, **Separation** offers an inline separator for the joint between each pair of powered stages. For a Terra return, fit a **Recovery** parachute to the pod and another inline separator below it. At tier 3, snap radial separators onto a core tank, then attach side tanks or boosters to the exposed joints. The separator sets the symmetry. You can also add the separators last. Tier 4 adds a lighter inline separator.

Click the **layers icon** in Assembly, on the launchpad or in flight to see all pending stages. The next group is highlighted at the bottom. Drag one action anywhere onto another stage to fire them together. Drop a stage number onto another number to reorder the stack, or onto an action to combine whole stages. Tap **+** beside a gap to insert an empty stage, or drop an action directly on **+** to split it out. Use **−** to remove an empty stage. Space skips empty stages. You can do this with the mouse or by touch while flying. Tap a stage for details and use **Move** beside any action to choose a destination without dragging. The Launch slot stays at the bottom. You can move either ignition out of it. For a core-only liftoff, put the booster ignition in a new stage above Launch. Liftoff still needs a thrust-to-weight ratio above 1. Firing an upper separator first releases everything below it and cancels actions on the discarded hardware. A covered engine staged early arms until its nozzle is clear. The full **Staging** editor pauses flight. Each press of **Space** fires one numbered group, counting down to 00. Use the arrows to move ignition into its own group for a coast, or combine it with separation. With boosters, the core can also ignite at launch or on a separate press before separation. The padlock blocks manual staging. In-flight edits affect only the current vessel.

Fit the **Stage parachute** (tier 1) to recover a Scout, spent T-6 or T-9 and Kite together. Press **Space** just after apogee when deployment reads **Safe**. The pod has room for one main canopy (the stage pack or the lighter **Parachute** at tier 2), one **Drogue** (tier 3) and a pair or quartet of **Radial parachutes** (tier 4). Set symmetry to 4 before fitting a quartet. The drogue slows a fast descent. By default it fires after pod separation, with the main and radials together one stage later. Move any of these actions earlier or later in Staging. Without a pod separator the canopies carry the attached stages too.

Check each pack before pressing Space. **Safe** means the current pressure and heat are within limits. **Risky** indicates little margin or no airflow. **Unsafe** means deployment will tear or burn the canopy under current conditions. The main, drogue and radial pressure limits are 16, 50 and 20 kPa respectively. A pack staged in vacuum waits for airflow. Give canopies time to inflate, even when the indicator is green.

**Clear vehicle** empties the stack and can be undone. **Blueprints** opens saved designs. Unfinished drafts persist across reloads. **Assembly** compares thrust-to-weight ratio and delta-v before fitting a part. Early designs also show a vertical test and the change in projected apogee since the previous edit. Open **Flight plan** for the full burn trace. The test uses the flight simulator without launching or granting science.

**Mission control** tracks 24 one-time projects across seven hardware tiers and Terra fieldwork. Each upgrade requires a flight milestone and a science budget. Research opens parts in Assembly and keeps your existing design. The first upgrade can be funded entirely in flight.

Choose **EVA on Terra** at Meridian to ride the crew lift from your rocket to the pad. With a probe or unfinished vehicle, **Explore Terra** starts you on foot at the pad. After a capsule touchdown on land, **Explore Terra** starts at the landing site. The five survey sites stay at Meridian. After a splashdown, recover the capsule from the water. Within five metres of a crewed rocket, **Board rocket** returns you to launch controls. Walk with WASD, the arrows or the touch controls. Press **Space** or tap **Jump** during EVA. Start moving before jumping to carry that speed and direction into the air. Lower gravity gives you more time aloft. Land before sampling or boarding. Walk beyond the trails into the hills or follow the northern shoreline. The local map centres on you in white, with an amber ring for your starting point and five survey sites in green. Click or tap a site, flag or lander to open its action menu. **Inspect** works at a distance. Within four metres, choose the survey action, press **E** or tap the nearby prompt. Discoveries persist across career trips. Return within five metres and choose **Board** on the capsule or press **B**. A direct field visit can end anywhere via **Spaceport**.

**EVA propulsion** · Press **R** or tap the RCS meter. Hold **Shift** for up, **Ctrl** or **C** for down, and use WASD or the arrows for horizontal thrust in the air. Phones have separate thrust arrows. The pack can lift you on Selene. On Terra, jump first and burn to extend the jump or slow your fall. Release to coast under gravity. Fire opposite your motion to brake. A full pack carries 22 kg of propellant for about 600 m/s of delta-v, or 166 seconds of continuous thrust on one axis. Simultaneous vertical and horizontal burns use fuel twice as fast. Choose **Refill RCS** within five metres of the pad or board your ship before starting another EVA.

**Reaction wheels** · Every command module has electric wheels. Use A/D for pitch, Q/E for yaw and J/L for roll. They turn the ship and brake rotation on release without burning propellant. Open **Flight controls → Wheels** to check electric charge (EC) or switch the wheels off. With engines and RCS off, a spinning craft will keep turning in space when its wheels are off or out of charge.

Add an **Axis reaction wheel** (12 kN·m) or **Gyro reaction wheel** (36 kN·m) from **Assembly → Surface** for more torque. Fit them to the stage you want to keep. Battery banks add 800 EC each. Solar wings recharge in sunlight and running engines drive an alternator. With empty batteries, you can still steer with RCS or a firing engine.

**Rocket RCS** · Open **Assembly → Surface** and fit a Puff (500 N, 265 s vacuum Isp, 24 kg of propellant) or Surge (1,500 N, 230 s, 60 kg). Click to fit the highest compatible stage or drag to any tank. Use **X** for symmetry. Fit opposite pairs to cover all directions, since a single block cannot fire through the tank. An off-center burn creates torque, so place opposing blocks around the center of mass for balanced translation. Each block has its own tank and separates with its host stage. The main delta-v readout includes their mass and reserves their fuel for RCS.

**EVA crew** · Use the arrows beside the crew name during a field visit or spacewalk to switch between [five explorers](docs/screenshots/README.md#eva-crew). Your pilot remembers the choice across flights. Helmets are part of each species’ design. All five can explore, collect samples and board under the same conditions. Press **H** to hide the instruments for a photo.

For unrestricted building, select **Sandbox** in Mission control. Each mode retains its own vehicle. Existing designs from before the career update are in Sandbox.

## Fly a fleet

On the pad, check the instruments and the next staging group with the engines off. Press **Space** or tap **Stage** to ignite immediately. Release Space and press it again to fire the next group. You control the turn, throttle, staging and orbital insertion. The flight instruments show vertical and horizontal velocity and time to apoapsis.

Career and Sandbox both leave launch, landing and transfers to the pilot. Attitude holds can keep the vehicle pointed in a chosen direction. **Plan docking** and maneuver nodes let you preview burns. You choose when to fire the engines.

1. Press **F** and choose **New craft**. Assemble a new vehicle or open a saved blueprint, then launch. Your first ship stays in your solar system.
2. Press **M** to see your ships in amber. Select one in **My fleet** and choose **Fly this craft**, or switch directly with **[** and **]**. Each handoff pauses the game. Press **P** to resume.
3. In a stable orbit, pick another coasting ship around the same body. Choose **Rendezvous** and compare time and fuel cost. Selecting a route adds three editable nodes without firing the engines. If you leave during the approach, review the new intercept when you return. Once within 100 m and below 1 m/s relative speed, use **Transfer fuel** to send or receive propellant. Click the other vessel’s tag to take control.
4. Open **Fleet** to revisit a recorded event. **Resume from here** starts a separate flight and preserves the original. **Archive** keeps recovered, retired and lost flights. **Reuse design** copies the vehicle into Assembly.

While you fly, ships in stable orbits coast, landed ships stay on the surface and docked ships follow Meridian. Free trajectories can cross into another world’s gravity. Unarmed nodes stay editable and roll forward each orbit. Switching ships cancels an armed maneuver, leaving the ship to coast. The game suspends powered manual flight and low approaches. Suspended ships stay on the map and in Fleet.

Your fleet and mission logs are saved in this browser on this site. The offline file and the server have separate storage. Each mission keeps up to ten playable events, including its starting point.

## Training expeditions

On the launchpad, open **Fleet → Training** and start with **First light** on Selene. Each route has three playable chapters. Pick a chapter to practise it or follow **Next mission** through all three. Open the vehicle name to edit your rocket.

- **Ascent** — Press Space for ignition. Steer with A and D or drag the pitch scale. Separate empty stages with Space. During coast, watch the ignition window. Hold Space for insertion and release inside the speed band. **Continue in orbit** carries this flight into the simulator.
- **Docking** — Translate with WASD or the arrow keys. Space accelerates and X brakes. Lateral jets arrest drift on release. Closing speed persists. On Ember and Frost, compare the remaining range with the braking distance and track the rotating port. **Board Meridian** lets you refuel and undock.
- **Landing** — Steer with A and D. The arc predicts where you will coast after releasing steering. Hold Space to brake. On Ember, the engine pulls right under thrust. On Frost, a plume at 12 m can push you off target. Start braking before the burn limit and allow time to trim sideways drift.
- **Surface survey** — Choose **Deploy surface crew**. Walk the white dot into the green ring, take a sample and walk back. Board, relaunch and fly the return trajectory to Terra. Stage the pod separator and parachute during your return. Recover the landed capsule for 25 science per new sample type.

Open **Cargo** for Express and Research objectives. Extra mass cuts your fuel margin. Each first delivery earns 10 science. Pod mass also affects docking and descent fuel. A better ascent earns more thruster fuel, and a better capture earns more landing fuel. A clear changes the next approach. A failed attempt preserves the conditions for practice.

Open the trophy for personal bests and the room standings. The room keeps scores for the current connection. Personal bests, science and samples stay in this browser. **Free flight** opens the full sandbox described below.

## Fly together

For a game on a trusted local network, run `npm ci`, `npm run build`, then `npm run preview -- --host --port 3000`. Open the **Network** URL printed by Vite before copying an invite. Use the same browser, address and port as before to keep access to your local saves. A localhost link works only on the host. Anyone who can reach this preview can play. Keep it off the public internet.

For a private deployment, [configure WorkOS and Convex](docs/convex.md#sign-in-as-the-first-pilot) and use `npm start`. This server checks admission before serving the game or connecting a pilot to a room. Configure [multiplayer access](docs/convex.md#personal-visits-and-shared-systems) to admit additional pilots. To try the account flow locally with a temporary pilot, run `npm run demo`.

For signed-in play, choose **Personal** or **Shared** independently of Career and Sandbox.

Open **Friends** beside the pilot menu in the picker or in flight. Copy your code from the pilot menu or **Add friend**. Enter a friend's code, check their pilot name and send a request. After they accept, use **…** beside their name to fly together.

Choose **Ask to join → Send request** to keep flying while you wait. Open Friends to cancel or check the countdown. When the owner accepts, choose **Join → Join now** once your ship is safe to leave. A direct invitation skips the request. You can decline an invite or cancel one you sent.

- **Personal** pauses when you leave. Open **Friends → Allow join requests**. Invite a friend directly or choose **Accept** or **Decline** when they ask to join. Only you control time warp and reverts. Turning off requests leaves current guests connected. Keep flying during a visit, even mid-burn. After the last guest leaves, your browser takes over once it can keep up with every ship.
- **Shared** lets your friends fly without you. Time passes even when everyone is away. The first pilot online holds time warp and can pass it to another pilot in Friends. Anyone can return to 1×. Nobody can revert.

### Developer mode

Administrators can open **Solar systems → Admin** to see users, their roles and the number of systems each owns. Choose **Send invitation** to invite a player by email. Use the invited address to sign in within seven days.

Administrators can check **Developer mode** when creating a Sandbox. It starts off in every new system. Open **Settings → Developer tools** or press **F3** to adjust impact physics. The settings follow that solar system between devices, Personal visits and the Shared server. Only the owner can change them. Everyone flying there experiences the same physics. Developer flights stay off the Atlas, including after you reset the sliders. Press **V** for ordinary flight telemetry in any system.

### Chat

Open the small chat bubble at the bottom right, or choose **Message** from a friend’s actions. Direct messages are private to two accepted friends. **System chat** is available during a Personal visit and in a Shared system. Anyone who joins that system can read its last 30 days of conversation.

Press **Enter** to send, **Shift+Enter** for a new line and **Esc** to close. Scroll up for earlier messages. The dot indicates unread messages. Mute a conversation with the bell to hide its dot. All messages expire after 30 days.

### Local orbit sharing

1. Open the pilots button on the launchpad. Choose **Create room** and **Copy invite link**. You can also join by room code. A room code selects a room among pilots who already have access to that server. Each room holds up to 32 connections.
2. Launch and fly to orbit. Other pilots see your path in green when you coast in a stable orbit.
3. Press **M** and select a callsign to follow that pilot. Inspect altitude, orbital period and time warp. Pause your own clock to watch the other pilot move. A burn withdraws the path until the next stable coast. Disconnecting removes the ship.
4. For **In sync**, coast around the same world with orbital periods within 1%. Use maneuver nodes to adjust your orbital period. Each pilot earns 15 science once. You can fly at different speeds and still match periods.

Local play joins the public room by default. Each browser flies its own vehicle. Other players cannot collide with you, dock with you or take control. Meridian station still supports docking.

## Fly offline

Run `npm run build` after installing dependencies, then open `dist/Apogee.html` directly in a modern browser. The file includes code, artwork and fonts and can run offline. Enable WebGL 2 for 3D flight and surface picking. Without it, the game uses a simplified flight view, click-to-fit controls and a software-rendered rotating map.

## Build, rehearse and fly

Choose **Assembly** on the launchpad. Fit parts, then choose **Flight plan**. Compare core fuel load and ignition timing. **Save a copy** preserves the current design locally. **Vertical test** simulates a straight climb at full throttle with separation at burnout. The plot shows altitude, staging times, peak dynamic pressure and remaining Δv. The test runs on a separate copy of the vehicle.

In Sandbox, try a late core ignition on the example vehicle below. The boosters alone have too little thrust to lift it on Terra. Return to simultaneous ignition, launch, and try cutting the engines just after clearing the pad. After an impact, **Edit vehicle** returns to the hangar with your design intact. **Retry** launches the same vehicle again.

The gear menu contains the guide and sound settings. In flight, the sliders beside the navball reveal steering, attitude holds and zoom. Tap the eye icon to hide the instruments and tap the scene to bring them back.

### Inspecting parts

In Assembly, right-click a part or tap it on a touchscreen. Use **G** and **Shift+G** to cycle through installed parts, including hidden ones. The info button beside Undo opens the same controls. Drag a tank’s propellant slider from empty to full. The chain and count show which tanks will change. Unlink to edit just one copy. The main stack preset in Flight plan replaces individual loads on that stack.

On the pad and in flight, click or tap a part for read-only instruments. When the readings need more room, use the icons to show all readings, fuel or specifications. Press **Esc** to close.

### One-way fuel pumps

In **Assembly**, choose **Pumps** and click the source tank. Move the pointer to preview the pipe, then click the receiving tank. The arrow points toward the receiver. A pump stays on its source tank when the receiver separates or breaks off. A disconnected pump stops transferring fuel and still contributes mass. Each pump spans up to 6 m between tank centers, weighs 25 kg and moves up to 200 kg/s. Out-of-reach tanks turn orange. Remove the pump before moving its tanks farther apart than 6 m. Press Escape to cancel a pending pipe.

**Symmetry** connects every matching side tank to the chosen center tank, in either direction. On a four-tank ring, connecting adjacent tanks creates a second pair across the rocket. Choose **Single** to connect just two tanks, including opposite copies. The Assembly list uses the same tank numbers as the overlay. Click a route to reverse it or × to remove it. In the pump tool these edits follow the selected symmetry mode. Undo restores the whole edit.

Pumps run throughout flight, even while coasting. They slow down when the receiving tank fills, stop when the source empties and stay with their source tank at separation. If the destination leaves first, the outlet reads Disconnected. Check the direction and live flow in the staging panel. The displayed vacuum delta-v assumes full throttle and separation at side tank depletion.

Try two T-12 side tanks on a T-36 core with three Vector engines. Pump inward at full throttle, then retry at 75%. The two pumps together can replace what the core burns at the lower throttle.

## Watch a sunrise from orbit

On Terra, open **Morning** on the launchpad to choose the Sun’s position. Morning is the default. Noon, Evening and Night shift the planets around Sol together so the pad reaches that hour now. The moons keep their positions relative to their planets. The choice is saved with the flight.

Before launch, the pad and the system map share the system clock. Press **.** or use the arrows beside the clock to warp up to 100,000× while you wait for daylight or a launch window. **Locate launch site** keeps the map turning with the pad. Terra spins upright, so every launch from its equatorial pad starts in the plane of the system. Warp stops in Assembly.

In a stable coasting orbit, open **System Map → Show ground track**. Cyan shows the orbit. The dotted gold line follows the point directly below the ship over the next revolution, allowing for the planet’s spin. Use the grid button to hide surface annotations. You can drag the camera without changing the orbit. Flight and map now use the same mission clock.

Select **Sunlit**, **Penumbra** or **Eclipse** beside the clock to see location, irradiance and the next light change. The gold strip forecasts direct sunlight over one coast. A burn or encounter can move those times. From Flight, choose **Look toward Sol** to point the camera toward the star. Press **0** to return.

## Return a sample from Selene

This walkthrough uses the Sandbox workshop. The same design becomes available in Career at tier four.

1. In **Assembly**, fit Scout, a Meridian tank, a Meridian engine and an inline separator. Add T-64 and Vector. Select 2× symmetry and fit B-18 and Swept fins. Open **Staging**. Add a parachute, fit an inline separator below Scout, and fit the radial separators to B-18. All tiers are available in the sandbox.
2. Drag a part to the highlighted mount or click to fit it. In **Surface**, drag equipment onto the exposed tank. Drop height and angle determine its position. Drag the view around to reach the far side. On touch screens, start a drag on the grip. Use undo and redo to compare designs.
3. Check your liftoff thrust-to-weight ratio. It must exceed 1 on the chosen world. Return to the pad and press **Space**.
4. Fly into orbit and plan a prograde burn to raise apoapsis to Selene’s orbital distance. Time the burn so that Selene reaches the crossing when your ship does. On entering Selene’s gravity, check your new trajectory and burn retrograde to capture.
5. Lower periapsis toward the surface. Deploy gear and watch radar altitude and surface speed. Use thrust to brake the descent and cancel sideways motion before touchdown.
6. With a crew pod, choose **Start EVA**. Walk with **WASD** or the arrow keys, take a sample and board. **Relaunch** ignites the engines. Steer and stage to reach orbit.
7. Leave Selene opposite its direction of travel around Terra. Adjust the return trajectory until periapsis enters Terra’s atmosphere. Press **Space** once per group to drop remaining stages and separate the capsule. Use Retrograde to point the heat shield into the airflow. Stage the parachute on descent. At touchdown choose **Recover flight**.
8. To start over, use the curved arrow beside the flight clock. On the pad, open the map to select a new launch location. All worlds except the star and the gas giant have launch sites.

The design, settings, site and records are saved locally when browser storage is available. Open **Mission control → Save flight** to create one local checkpoint. Loading it restores the craft, remaining propellant, time, samples and maneuver plan in a paused state. Resume with **P**. Reloading without saving loses changes since the checkpoint. File storage depends on the browser and the path used to open the game.

## Other flights

- **Plan docking** in Terra orbit to compare routes to Meridian or choose **Target station only**. Fly the nodes, then use the cyan square for the station direction and the velocity markers for relative motion. The crossed square means the station is behind you. The port captures within 14 m at less than 0.3 m/s relative speed with the throttle closed. Transfer fuel from the depot and undock.
- **Interplanetary flight** starts with a departure burn. Use the map to compare the planets’ positions. Each change of gravitational influence changes the reference frame for your instruments. Plan your arrival burn and leave propellant for capture.
- **Manual landing** on Terra or a moon works best with the gear down, low sideways drift and an upright vehicle. Deploying gear switches to radar altitude. The suspension can absorb about 17.7 m/s vertically on a light lander. Heavy landers bottom out sooner. Check the surface log for compression, energy absorbed and parts lost.
- **Impact damage** starts at the point of contact. Engines tolerate 7 m/s, tanks 6 m/s, separators 9 m/s, probes 12 m/s and crew pods 14 m/s. A broken part absorbs some energy before the next part hits. A surviving upper stage can relaunch with enough fuel and thrust. A surviving pod can be recovered.

## Reading the orbit

Apoapsis is the high point of your orbit. Periapsis is the low point. Both must clear the atmosphere for a stable orbit. A climb can take you into space while leaving periapsis underground. Adding horizontal velocity near apoapsis raises periapsis. Watch both heights and press **X** to cut thrust.

## Plan a maneuver

1. Coast in a stable orbit. Press **M** and click the cyan orbit, or choose **Add maneuver**. In a Personal system without guests, press **P** to pause while you plan.
2. Drag the gold diamond, move the time slider, or snap to the next **Ap** (highest point) or **Pe** (lowest point). To raise your orbit, try **Pe** and enter **100** for prograde.
3. The dashed gold path and gold figures predict your new orbit. Use the fit icon beside **Maneuver** to see the entire path. **Normal** tilts the orbit and **Radial out** pushes outward in the orbital plane, perpendicular to velocity. Negative values reverse the direction. Type a precise value or use the buttons for 10 m/s steps.
4. Select **Add next burn**, set the new marker at **Ap** and choose **Circularize**. The second marker uses time since the preceding burn. Each successive path starts from the previous prediction. Queue up to six burns, or remove the last one to change an earlier leg.
5. Choose **Fly manually**. The gold diamond on the navball points along the planned burn. A crossed diamond points the opposite way. Steer and throttle by hand. The timer counts through the node and the remaining Δv reflects actual thrust, including translation jets. Cut the engines and select **Next node** or **Finish burn**.

The editor shows total cost and final predicted orbit. A plan stays editable until the first thrust or until you reach a node selected for manual flight. Without that selection, an unused node rolls forward each orbit. The preview assumes gravity from the current world alone. Finite burns, drag and encounters can change the outcome.

**Auto** becomes available with Heavy lift, Career tier 7, and is always available in Sandbox. Choose it to arm the sequence. When flying alone the computer warps to each marker. During a visit the host controls time warp. In Shared systems the computer follows the warp holder’s clock. Each burn spends fuel for an instantaneous velocity change. **Cancel burn** disarms the queue.

## Camera and map

Drag sideways to circle the vehicle and drag down for a view from above. The camera stops above the launch deck. If the tower comes between you and the rocket, it fades out. In orbit, zoom out past 0.6× to pull away from the horizon. At 0.12× the wider view shows the entire globe from the default angle. Orange brackets mark the vehicle. Press **0** or click the zoom readout to reset.

On the system map, click a world, vehicle, or label to lock the camera to it. Double-click or double-tap to frame it closely. You can also choose a target from the selector. Rotation, zoom and time warp keep the target in the center of the map viewport. Pan or press **Following** to release the lock. **Planet view** fits the selected planet and its moons. The compass restores a top-down view.

To explore the orbital sandbox, pick **Osprey** from **Orbital traffic** and warp the clock to **100×**. Follow the ship across Terra, then select **Cairn** to visit Selene. **Traffic** hides the other objects. The orange arrow marks your flight. Looking at another ship leaves your own controls and guidance intact. **Track vehicle** or **Backspace** returns to your craft. The sample traffic is observational. Meridian also supports docking. See [adding orbiting objects](ARCHITECTURE.md#orbital-sandbox) to extend the catalog.

Sol, planets, moons and orbital paths share the same physical scale. Hollow locator symbols keep distant worlds selectable at subpixel sizes. The orange arrow points along your ship’s nose. When you look along its axis, a dot means the nose points toward you and a cross means it points away. Scroll in over a world to track it. Drag to rotate around it. The sun icon points toward Sol from a local system. Fold the inspector with the button beside the world selector.

## Controls

| Input                                                              | Action                                                                              |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Drag the vehicle view                                              | Orbit the camera in assembly, on the pad or in flight                               |
| Wheel, pinch or + / −                                              | Zoom, from 0.12× to 4× in flight                                                    |
| 0                                                                  | Reset the vehicle view, or return to the system overview or active orbit on the map |
| F                                                                  | Open Fleet and mission logs                                                         |
| [ / ]                                                              | Switch to the previous or next ship                                                 |
| F3                                                                 | Toggle developer tools in a developer Sandbox                                       |
| V                                                                  | Toggle flight telemetry                                                             |
| H                                                                  | Hide or restore flight instruments. Use Shift + H while rocket RCS is armed         |
| M                                                                  | Switch between vehicle and system map                                               |
| Map Shift-drag, middle-drag, Shift + arrow keys or two-finger drag | Pan                                                                                 |
| Map click / double-click                                           | Follow / frame a world or vehicle                                                   |
| Map drag, right-drag, arrow keys or one-finger drag                | Orbit the map camera                                                                |
| Map wheel or pinch                                                 | Zoom around the locked object or the pointer when unlocked                          |
| Map Backspace or backquote                                         | Return to your active vehicle or launch world                                       |
| Space                                                              | Launch, activate the next staging group or jump during EVA                          |
| A / D                                                              | Pitch from local vertical                                                           |
| Q / E                                                              | Turn heading left / right                                                           |
| R                                                                  | Toggle the rocket thrusters or EVA pack                                             |
| J / L                                                              | Roll with rocket RCS off                                                            |
| U / O                                                              | Roll with rocket RCS on                                                             |
| H / N, I / K, J / L                                                | With rocket RCS on, translate forward / back, up / down, left / right               |
| Left Shift / Left Ctrl                                             | Hold to raise / lower throttle in flight view. Release to keep the setting          |
| W / S                                                              | Raise / lower throttle in flight or map view                                        |
| X / Z                                                              | Cut thrust / full thrust                                                            |
| , / . (comma / period)                                             | Slow down / speed up time warp                                                      |
| Alt + , / .                                                        | Slow down / speed up physics warp                                                   |
| / (slash)                                                          | Return to 1× time                                                                   |
| T                                                                  | Cycle time warp                                                                     |
| P                                                                  | Pause or resume                                                                     |
| Ctrl or Cmd + Z / Shift + Z                                        | Undo / redo in assembly                                                             |

The navigation ball's gold reticle marks the nose. Blue faces space and brown faces the ground. The green marker shows the direction of travel and the pink marker its opposite. Prograde, retrograde and radial holds steer automatically. Choose Free to release the hold. Attitude inputs override guidance. In manual flight, pitch gradually toward 90 degrees, raise apoapsis above the atmosphere, coast toward it and accelerate horizontally until periapsis also clears the atmosphere.

## What the simulation models

- Three-dimensional motion uses SI units, inverse-square gravity, analytical coasting on isolated conic paths, numerical integration for powered flight and encounters, variable mass and staged propulsion. Planets and moons orbit on circular, coplanar paths. Gravity switches at spheres of influence. This patched-conic model leaves out simultaneous perturbations by multiple bodies. The ship can fly inclined orbits.
- Rotation affects the launch velocity, atmosphere, landmarks and terminator. Terra spins upright and completes a rotation in 12 hours. Other worlds also have axial tilt. The speed readout and navball use motion relative to the surface while flying in the atmosphere or with gear down. Elsewhere they use velocity relative to the center of the current world.
- Drag varies with airspeed, density, Mach number, exposed area and attitude. Each fin responds to local airflow, rotation and bend. Moving fins across the center of mass can reverse their effect on stability as fuel burns. The angular model approximates the vehicle as a slender stack with damped controls. Solar absorption, reflected sunlight, planetary infrared, heat transfer between fins and hull, atmospheric heating, finite ablator, parachute inflation and accumulated overstress can affect survival. These are gameplay approximations.
- Every system uses the same dimensions. Terra has a radius of 600 km. The five planets have eight moons between them. All solid worlds have launch sites. The gas giant and star have no landing surface.
- The WebGL renderer combines a curved surface, procedural terrain, atmospheric shading, a spherical cloud layer between 850 and 1,950 m on Terra, sky artwork and local meshes. Radar, collision and EVA sample the same rotating terrain on every solid world. Terra’s oceans stop descent at the water surface. Some distant scenery is illustrative. EVA is limited to the landing area.
- Surface equipment adds mass and drag until the core stage drops. Radiators increase cooling. Other equipment has no independent power or science simulation. Meridian is the only docking depot. The game runs locally for one player.

## Development

Use Node.js 24 and npm. Run `npm ci` in a fresh checkout. The game, relay, build scripts and tests use strict TypeScript. Svelte 5 powers the game controls and the static SvelteKit app for accounts and solar systems. See the [frontend decision](ARCHITECTURE.md#frontend-decision) for how the two builds share the same origin. Node runs the headless game and the hosted backend.

Work in short-lived branches from `main` and open small pull requests back to it. See [contributing](CONTRIBUTING.md) for the review process.

- `npm run fmt` and `npm run lint` run Oxfmt and type-aware Oxlint on branch and working tree changes. Use `npm run fix` to apply safe fixes and format. Pass paths after `--` to target one area, e.g. `npm run lint -- src/flight`.
- `npm run check` checks formatting, lint, TypeScript, Svelte diagnostics, Convex types, Node tests and the web, offline and hosted builds.
- `npm run ci` runs the [pull request checks](CONTRIBUTING.md#check-your-work), including coverage and two-profile Chrome tests with a temporary Convex database. It needs no hosted credentials.
- `npm run demo` starts the [local hosted demo](docs/convex.md#try-the-hosted-app-locally) with a temporary pilot.
- `npm run dev` starts Vite with the multiplayer relay.
- `npm test` runs the headless simulation, map camera and framework tests.
- `npm run harness:replay`, `npm run harness:saves` and `npm run harness:staging` are [on-demand harnesses](CONTRIBUTING.md#test-harnesses) for changes to flight, saves and staging. CI does not run them.
- `npm run build` creates the static application in `dist` and its standalone HTML edition.
- `npm run test:world` flies two ships through switching, replanning, fuel transfer, reloading and revisiting a launch against the current build.
- `npm run test:browser` builds and checks two live pilots, room invites, orbit matching, rotation beneath orbits, sunlight and eclipse contrast, camera rotation and reset, 3D drag-and-drop, mouse and two-finger map gestures, offline play, maneuver planning and execution, flight controls, persistence and the expedition scenarios using Playwright with installed Google Chrome.
- `npm run test:mission` checks lunar EVA, docking, maneuver planning and narrow-screen controls against an existing build.
- `node tests/check.ts` captures desktop and mobile views under `/tmp` after a build.

For a [release](docs/releases.md), run `npm run ci:release` locally. Pushing a version tag on a commit from `main` prepares a GitHub draft with the offline game, hosted archive and checksums. A maintainer reviews and publishes it.

The [Classic release](https://github.com/andreasmwenzel/apogee/releases/tag/classic) preserves the original offline build with its SHA-256 checksum. Use a separate browser profile for Classic to protect current saves.

## License and credits

Copyright © 2026 Andreas Wenzel and Apogee contributors. Apogee is licensed under the [GNU General Public License version 3 only](LICENSE) (`GPL-3.0-only`). [Third-party libraries, icons and fonts](THIRD_PARTY.md) retain their own licenses.

Thanks to **Kerbal Space Program** for inspiring the joy of building, flying and trying again. Apogee is an independent project.
