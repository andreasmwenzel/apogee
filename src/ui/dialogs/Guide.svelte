<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import ActionButton from '../components/ActionButton.svelte'
  import { dist } from '../components/model.ts'
  let { s }: { s: AppState } = $props()
  const keys = [
    ['Space', 'Ignite / next stage / jump on EVA'],
    ['R', 'Toggle rocket RCS or EVA pack'],
    ['Shift / Ctrl', 'EVA thrust up / down'],
    ['E / B', 'Interact / board on EVA'],
    ['A D', 'Pitch left / right'],
    ['Left Shift / Ctrl', 'Throttle up / down in flight'],
    ['W S', 'Throttle up / down in flight or map view'],
    ['Q E', 'Turn heading left / right'],
    ['J L', 'Roll · U/O with RCS'],
    ['+ −', 'Zoom in / out'],
    ['0', 'Reset camera'],
    ['H', 'Hide instruments · Shift H with RCS'],
    ['F3', 'Toggle debug panel'],
    ['V', 'Flight telemetry'],
    ['X Z', 'Cut / full thrust'],
    ['M', 'System map'],
    ['P', 'Pause / resume'],
    [', .', 'Slow down / speed up time'],
    ['/', 'Return to 1× time'],
    ['T', 'Cycle time warp'],
  ]
</script>

<p>
  Build a vehicle in Assembly. Choose a launch site on the system map or use Terra. Check the first ignition
  group and a thrust-to-weight ratio above 1 on the pad. Press Space or tap Stage to ignite immediately.
  Release and press again to fire the next group.
</p>
<h3>Research</h3>
<p>
  Career starts with sounding rockets. The clipboard shows research goals and the hardware in each tier. A
  flight can return useful data even if it crashes. The vertical test in Flight plan uses full throttle and
  stages at burnout.
</p>
<h3>Terra</h3>
<p>
  Explore from the spaceport or a landed capsule. Use WASD, the arrows or the walk controls. Press Space or
  tap Jump. Choose your direction before takeoff. Only an RCS burn changes your path in midair. The map shows
  your position in white, camp in amber and survey sites in green. Click or tap a site, camp flag or ship to
  inspect it and see its actions. Survey within 4 m, or board within 5 m of the capsule.
</p>
<h3>EVA pack</h3>
<p>
  Press R or tap RCS to arm the jets. Hold Shift to thrust up and Ctrl or C to thrust down. Use WASD in the
  air for lateral thrust. Release to coast and fire opposite your motion to brake. On Terra, jump first. On
  Selene you can lift off directly. Each burn uses propellant. Return to the camp flag or board your ship to
  refill.
</p>
<h3>Assembly</h3>
<p>
  Drag parts onto the glowing attachment points. Drop between sections to insert or over a matching part to
  swap. Mix any tanks and engines. Each engine draws from the tanks directly above it. Fit an inline separator
  below the engine to start another stage. Side tanks have their own engine mounts. Each booster is a single
  part. Press X while holding it to preview 1×, 2× or 4× symmetry. Press C to cycle between 15°, 5° and free
  placement around the hull. Height stays continuous. Drag a section or click to pick it up and click again to
  place it. Parts below the joint move together. Grab the top part to move the whole vehicle. Align orange and
  green connectors to attach, or hold Shift to move freely. Drop in the catalog to remove a section. Press Esc
  to cancel. Drag empty space to rotate.
</p>
<h3>Reaction wheels</h3>
<p>
  Command modules use electric charge (EC) to turn and brake the ship. Open Flight controls to check the
  charge or toggle Wheels. Add Axis or Gyro reaction wheels from Surface for faster turns. Battery banks store
  more charge. Solar wings recharge in sunlight and firing engines recharge the batteries. RCS works even with
  empty batteries.
</p>
<h3>Rocket RCS</h3>
<p>
  Fit Puff or Surge RCS from Surface to any tank. Mount opposite pairs to balance thrust. Each block carries
  its own propellant. Press R to enable the jets, then use H/N for forward/back, I/K for up/down and J/L for
  left/right. Use U/O for roll while armed. Release to coast. An off-center burn can turn the ship.
</p>
<h3>Staging</h3>
<p>
  Fit a Stage parachute for your first Terra landing. On a Scout with a T-6 or T-9 and Kite, press Space just
  after apogee when deployment reads Safe. High altitude research unlocks inline separators and a lighter
  parachute. Fit a separator between powered stages. A separator under the pod lets it detach. A parachute can
  also fly with the stack still attached, but the extra weight increases landing speed. Fit radial separators
  to boosters or side tanks at tier 3.
</p>
<p>
  Click the layers icon in Assembly, on the pad or in flight. The next group is highlighted at the bottom.
  Drag a number to another number to reorder stages. Drop an action onto another stage to fire them together.
  Tap + for an empty stage or drag straight to + to split an action out. Remove an empty stage with −. Space
  skips empty stages. Tap a stage and use Move beside any action to choose its destination. You can move the
  core and boosters independently. Leave enough thrust in Launch for liftoff. An upper separator releases
  everything below it. An engine armed while covered fires once exposed. Space fires one group at a time,
  counting down to 00. The padlock blocks manual staging.
</p>
<h3>Navigation ball</h3>
<p>
  The gold reticle marks the nose. Blue faces space and brown faces the ground. Green marks your direction of
  motion, pink its opposite. Use Prograde to accelerate or Retrograde to brake. Switch to Free for hand
  flying.
</p>
{#if !s.career}
  <h3>Flight control</h3>
  <p>
    Manual leaves steering, staging and burns to you. Coached adds pitch and timing cues for a Terra ascent.
    Orbit assist handles steering, throttle and staging. It cuts thrust at the target apoapsis and counts down
    to the next burn. It releases control once periapsis clears the atmosphere.
  </p>
{/if}
<h3>Reach orbit</h3>
<p>
  Climb straight up, then pitch gradually east toward 90°. Cut thrust when the high point (apoapsis) clears
  the atmosphere. The estimate assumes you coast without drag. Near the top, burn horizontally until the low
  point (periapsis) also clears the atmosphere. Cut thrust again. In orbit, open Flight director for landing
  and return maneuvers.
</p>
<div class="keys">
  {#each keys as [key, label]}<div><kbd>{key}</kbd>{label}</div>{/each}
</div>
<h3>Sunlight and rotation</h3>
<p>
  {#if !s.system}Choose the launch time above Meridian.{/if} In System Map, use Locate launch site and 300× to watch
  Terra turn. Preview time resets when you leave. In flight the map follows mission time. Select Sunlit or Eclipse
  by the clock to see the next transition. In orbit, Show ground track draws one coast around the planet as a gold
  dotted line. The grid button hides both the grid and the ground track.
</p>
<h3>Maneuver nodes</h3>
<p>
  In a stable orbit, press M and click the cyan path or select Add maneuver. Drag the gold diamond to change
  the time, or choose Ap or Pe. Prograde speeds you up, normal tilts the orbital plane and radial out pushes
  away from the planet. Enter negative values to reverse direction. Circularize calculates the burn for a
  circular orbit at the node. The dashed gold path predicts the result up to impact or escape, ignoring drag
  and other bodies. Add next burn queues up to six maneuvers. Each new timer starts after the previous burn.
  Fly manually shows the remaining velocity change on the navball. The gold diamond points along the burn, and
  the crossed diamond points the other way. Steer, throttle and cut the engine yourself. Finish burn clears
  the target. Next node advances the plan. Auto-execute is available in Sandbox and at Career tier 7.
</p>
<h3>Land and return</h3>
<p>
  Open Mission control to save a checkpoint. In low Selene orbit choose Land on Selene. Landing guidance
  cancels horizontal velocity and brakes with the remaining propellant. On the surface, take a spacewalk, use
  WASD to explore, sample and board. Relaunch and reach a low equatorial orbit. Choose Return to Terra with a
  parachute fitted. Guidance hands control back before entry. Press Space to drop the remaining stages and
  separate the pod. Keep the heat shield facing into the airflow. On descent, check altitude and speed before
  staging the parachute. For Scout on Terra, try deploying near 2 km below 140 m/s. Recover the flight to
  return to the pad.
</p>
<h3>Manual landing</h3>
<p>
  Deploy gear to see radar altitude and surface speed. Land upright with little sideways drift so the legs can
  compress. Extra mass reduces their travel margin. Engines withstand 7 m/s, tanks 6 m/s and pods 12–14 m/s.
  Each broken part absorbs some energy before the next one hits. For a manual Terra return, lower periapsis
  into the atmosphere and cut thrust. Stage the pod separator and parachute separately. The drogue handles
  higher speeds. Use the main and radial canopies to land. Check Safe, Risky or Unsafe before deploying. High
  heat or air loads can destroy the canopy. Allow time for inflation.
</p>
<h3>Fleet · F</h3>
<p>
  Launch another craft from Fleet. Switch ships with [ or ]. Unattended ships coast and guided transfers
  continue. Switching cancels armed maneuver burns. Select two ships orbiting the same body to plan a
  rendezvous.
</p>
<h3>Mission control</h3>
<p>
  The clipboard opens objectives, research and the local flight checkpoint. Career research uses flight data
  and Terra surveys. Sandbox has a separate workshop with all parts available.
</p>
<h3>Docking and other planets</h3>
<p>
  In Terra orbit, Plan docking offers two routes to Meridian or a station target without a route. The cyan
  square marks the station and the velocity markers show motion relative to it after the burns. The port
  latches within 14 m with engines off and relative speed below 0.3 m/s. Transfer propellant before undocking.
  To travel farther, select another planet from the map menu and review its departure window and fuel
  requirements.
</p>
<h3>Visit a moon</h3>
<p>
  Once in a low prograde orbit, choose Explore moons, select a destination and begin a guided transfer. Your
  ship spends fuel on departure and capture.
</p>
<p>
  Time warp reaches 25× under power and 5,000× while coasting in space. Drag to orbit the vehicle. Press 0 to
  reset the view. On the map, the orange arrow shows where your ship points. A dot means the nose faces you
  and a cross means it faces away. Select a world or vehicle to follow it. Double-click to frame it closely.
  Backspace returns to your ship. Pan or press Following to release the camera. Traffic hides or shows other
  objects. Drag or press the arrow keys to rotate the map in 3D. Hold Shift to pan. Middle-drag and two-finger
  drag also pan. Scroll or pinch to zoom. The compass returns to a top-down view. Worlds and their orbits
  share one scale. Hollow markers locate tiny worlds. Point at a marker and scroll in to follow it. Use the
  sun icon to look toward Sol. Guided transfers require a low prograde orbit in the planetary plane.
</p>
<h3>Flight records</h3>
<p>
  Highest altitude &nbsp; {dist(s.best)}<br />Worlds orbited &nbsp; {s.orbits
    .map((id) => s.bodies[id].name)
    .join(', ') || 'None yet'}
</p>
<ActionButton a="close" class="primary wide">Got it</ActionButton>
