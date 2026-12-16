import type { Host } from './controllers.ts'
import { required } from '../required.ts'
import { research } from '../progress/career.ts'
import { Research, TestReport } from '../ui/research.tsx'
import { impactAdvice, flightModes } from '../flight/coach.ts'
import { surfaceMotion } from '../flight/rotation.ts'
import { render as mount, h as element } from 'preact'
import { missions, savedFlight } from '../progress/program.ts'
import { available } from '../vehicle/parts.ts'
import { Volume2, VolumeX, CircleHelp, Flame, Gauge, MoveUp } from 'lucide'
import { measure } from '../flight/sim.ts'
import { num, time, dist } from '../ui/components.tsx'
import { $, modal, button, icon, row, escapeText, dialog } from './markup.ts'

export function createDialogs({ s, vessels }: Host<'s' | 'vessels'>) {
  function program() {
    const data = savedFlight()
    const flight = data?.checkpoint.flight
    dialog(
      'Mission control',
      `
   <div class="choices">${button('career', 'Career', 'Career', s.career ? 'on' : '', !!s.f || !!s.count)}${button('sandbox', 'Sandbox', 'Sandbox', !s.career ? 'on' : '', !!s.f || !!s.count)}</div>
   ${
     s.career
       ? '<div id="research"></div>'
       : `<p>Sandbox · All ${available().length} parts available · ${s.science} science</p>
   <div class="objectives">${missions.map(([title, description, reward], i) => `<div class="${s.medals.includes(i) ? 'done' : ''}"><b>${s.medals.includes(i) ? '✓' : String(i + 1).padStart(2, '0')}</b><span><strong>${title}</strong><small>${description}</small></span><b>+${reward}</b></div>`).join('')}</div>`
   }
   ${button('tracking', 'Fleet · F · Switch ships with [ and ]', 'Tracking station · ' + vessels.entries.length + ' flights', 'soft wide', !!s.count)}
   <h3>Flight checkpoint</h3>
   <p>${flight ? escapeText(data.name) + ' · ' + s.bodies[flight.body].name + ' · T+ ' + time(flight.t) : 'No checkpoint yet. Save during flight or at touchdown.'}</p>
   <div class="choices">${button('saveFlight', 'Save flight', flight ? 'Overwrite save' : 'Save flight', '', !s.f || !!s.f.end)}${button('loadFlight', 'Load flight', 'Load flight', '', !flight || !!s.count)}</div>
   ${button('close', 'Back', 'Back', 'primary wide')}`,
      'program',
    )
    if (s.career) mount(element(Research, { s }), $('#research'))
    modal.scrollTop = 0
  }
  function settings() {
    dialog(
      'Simulation settings',
      `<div class="choices preferences">${button('help', 'Flight guide', icon(CircleHelp, 16) + ' Guide')}${button('sound', 'Toggle sound', icon(s.sound ? Volume2 : VolumeX, 16) + (s.sound ? ' Sound on' : ' Sound off'))}${button('debug', 'Toggle debug panel', icon(Gauge, 16) + ' Debug · F3', s.debug ? 'on' : '')}</div><h3>Planet scale</h3><p>Terra · ${dist(s.bodies[2].R)} radius · ${num(s.bodies[2].gravity / 9.80665, 2)} g. ${s.career ? 'Career is balanced for Standard. Large and Full size can put research goals beyond early hardware.' : 'Full size uses Earth dimensions and needs a high delta-v design.'}</p>
  <div class="choices">${[0.65, 1, 1.25].map((a, i) => button('scale-' + a, 'Scale ' + a, ['Small', 'Standard', 'Large'][i] + '<small>' + a + '×</small>', s.scale === a ? 'on' : '', !!s.f || !!s.count)).join('')}</div>
  ${button('scale-full', 'Full size', 'Full size · 6,371 km', 'soft wide ' + (s.scale === 'full' ? 'on' : ''), !!s.f || !!s.count)}
  ${s.f || s.count ? '<p>Return to the launchpad to change scale.</p>' : ''}
  ${button('room', 'Multiplayer', 'Multiplayer', 'soft wide')}
  ${location.pathname === '/play' ? '<p><a href="/account" style="color:inherit">Pilot account and sign out</a></p>' : ''}
  <h3>Planet rotation</h3><p>Rotating surfaces carry the launch vehicle and the local atmosphere. The speed display switches to orbital velocity above the atmosphere.</p>
  <div class="choices">${button('rotateOn', 'Rotating', 'Rotating', s.rotation ? 'on' : '', !!s.f || !!s.count)}${button('rotateOff', 'Static', 'Static', s.rotation ? '' : 'on', !!s.f || !!s.count)}</div>
  <h3>Flight control</h3>
  <div class="choices">${Object.entries(flightModes)
    .map(([key, label]) => button(key, label, label, s.pilot === key ? 'on' : '', !!s.count))
    .join('')}</div>
  ${button('close', 'Done', 'Done', 'primary wide')}`,
      'settings',
    )
  }
  function guide() {
    dialog(
      'Flight guide',
      `<p>Build a vehicle in Assembly, then launch from Terra or choose another surface on the system map. A liftoff thrust-to-weight ratio above 1 clears the pad.</p>
  <h3>Research</h3><p>Career starts with sounding rockets. The clipboard shows research goals and the hardware in each tier. A flight can return useful data even if it crashes. The vertical test in Flight plan uses full throttle and stages at burnout.</p>
  <h3>Terra</h3><p>Explore from the spaceport or a landed capsule. Use WASD, the arrows or the walk controls. Press Space or tap Jump. Choose your direction before takeoff. Only an RCS burn changes your path in midair. The map shows your position in white, camp in amber and survey sites in green. Click or tap a site, camp flag or ship to inspect it and see its actions. Survey within 4 m, or board within 5 m of the capsule.</p>
  <h3>EVA pack</h3><p>Press R or tap RCS to arm the jets. Hold Shift to thrust up and Ctrl or C to thrust down. Use WASD in the air for lateral thrust. Release to coast and fire opposite your motion to brake. On Terra, jump first. On Selene you can lift off directly. Each burn uses propellant. Return to the camp flag or board your ship to refill.</p>
  <h3>Assembly</h3><p>Drag parts onto the glowing attachment points. Drop between sections to insert or over a matching part to swap. Tanks feed the engine directly below their stack. Side tanks have their own engine mounts. Press X to change symmetry. Drag a section or click to pick it up and click again to place it. Parts below the joint move together. Grab the top part to move the whole vehicle. Align orange and green connectors to attach, or hold Shift to move freely. Drop in the catalog to remove a section. Press Esc to cancel. Drag empty space to rotate.</p>
  <h3>Reaction wheels</h3><p>Command modules use electric charge (EC) to turn and brake the ship. Open Flight controls to check the charge or toggle Wheels. Add Axis or Gyro reaction wheels from Surface for faster turns. Battery banks store more charge. Solar wings recharge in sunlight and firing engines recharge the batteries. RCS works even with empty batteries.</p>
  <h3>Rocket RCS</h3><p>Fit Puff or Surge RCS from Surface to a tank or orbital stage. Mount opposite pairs to balance thrust. Each block carries its own propellant. Press R to enable the jets, then use H/N for forward/back, I/K for up/down and J/L for left/right. Use U/O for roll while armed. Release to coast. An off-center burn can turn the ship.</p>
  <h3>Staging</h3><p>Start with a single powered stage. High altitude research unlocks inline separators and parachutes. Fit a separator between powered stages. A separator under the pod lets it detach. A parachute can also fly with the stack still attached, but the extra weight increases landing speed. Fit radial separators to boosters or side tanks at tier 3.</p>
  <p>Click the layers icon in Assembly, on the pad or in flight. The next group is highlighted at the bottom. Drag a number to another number to reorder stages. Drop an action onto another stage to fire them together. Tap + for an empty stage or drag straight to + to split an action out. Remove an empty stage with −. Space skips empty stages. Tap a stage and use Move beside any action to choose its destination. You can move the core and boosters independently. Leave enough thrust in Launch for liftoff. An upper separator releases everything below it. An engine armed while covered fires once exposed. Space fires one group at a time, counting down to 00. The padlock blocks manual staging. Orbit assist handles engine staging automatically.</p>
  <h3>Navigation ball</h3><p>The gold reticle marks the nose. Blue faces space and brown faces the ground. Green marks your direction of motion, pink its opposite. Use Prograde to accelerate or Retrograde to brake. Switch to Free for hand flying.</p>
  <h3>Flight control</h3><p>Manual leaves steering, staging and burns to you. Coached adds pitch and timing cues for a Terra ascent. Orbit assist flies the ascent. Open Flight director in the cockpit for optional automated maneuvers.</p>
  <h3>Reach orbit</h3><p>Orbit assist controls steering, throttle and staging. It cuts thrust when the high point (apoapsis) reaches the target. The countdown shows when the engines will restart. Burning east raises the low point (periapsis) above the atmosphere. Assist then cuts thrust and releases control. Suborbital means your current path intersects the surface. The apoapsis estimate assumes you cut thrust and coast without drag. In manual flight, climb straight up, then pitch gradually toward 90°. Raise your apoapsis above the atmosphere, coast to the top and burn horizontally until your periapsis also clears it.</p>
  <div class="keys">${[
    ['Space', 'Launch / next stage / jump on EVA'],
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
    .map(([k, l]) => '<div><kbd>' + k + '</kbd>' + l + '</div>')
    .join('')}</div>
  <h3>Sunlight and rotation</h3><p>Choose the launch time above Meridian. In System Map, use Locate launch site and 300× to watch Terra turn. Preview time resets when you leave. In flight the map follows mission time. Select Sunlit or Eclipse by the clock to see the next transition. In orbit, Show ground track draws one coast around the planet as a gold dotted line. The grid button hides both the grid and the ground track.</p>
  <h3>Maneuver nodes</h3><p>In a stable orbit, press M and click the cyan path or select Add maneuver. Drag the gold diamond to change the time, or choose Ap or Pe. Prograde speeds you up, normal tilts the orbital plane and radial out pushes away from the planet. Enter negative values to reverse direction. Circularize calculates the burn for a circular orbit at the node. The dashed gold path predicts the result up to impact or escape, ignoring drag and other bodies. Add next burn queues up to six maneuvers. Each new timer starts after the previous burn. Warp &amp; burn resumes flight and spends fuel at each marker. Cancel burn stops guidance and keeps the plan.</p>
  <h3>Land and return</h3><p>Open Mission control to save a checkpoint. In low Selene orbit choose Land on Selene. Landing guidance cancels horizontal velocity and brakes with the remaining propellant. On the surface, take a spacewalk, use WASD to explore, sample and board. Relaunch with orbit assist. Return to Terra from a low equatorial orbit, with a parachute fitted. Guidance hands control back before entry. Press Space to drop the remaining stages and separate the pod. Keep the heat shield facing into the airflow. On descent, check altitude and speed before staging the parachute. For Scout on Terra, try deploying near 2 km below 140 m/s. Recover the flight to return to the pad.</p>
  <h3>Manual landing</h3><p>Deploy gear to see radar altitude and surface speed. Land upright with little sideways drift so the legs can compress. Extra mass reduces their travel margin. Engines withstand 7 m/s, tanks 6 m/s and pods 12–14 m/s. Each broken part absorbs some energy before the next one hits. For a manual Terra return, lower periapsis into the atmosphere and cut thrust. Stage the pod separator and parachute separately. The drogue handles higher speeds. Use the main and radial canopies to land. Check Safe, Risky or Unsafe before deploying. High heat or air loads can destroy the canopy. Allow time for inflation.</p>
  <h3>Fleet · F</h3><p>Launch another craft from Fleet. Switch ships with [ or ]. Unattended ships coast and guided transfers continue. Switching cancels armed maneuver burns. Select two ships orbiting the same body to plan a rendezvous.</p>
  <h3>Mission control</h3><p>The clipboard opens objectives, research and the local flight checkpoint. Career research uses flight data and Terra surveys. Sandbox has a separate workshop with all parts available. Full size needs substantially more fuel.</p>
  <h3>Docking and other planets</h3><p>From a low equatorial Terra orbit select Dock at Meridian to rendezvous with the depot. Transfer propellant before undocking. To travel farther, select another planet from the map menu and review its departure window and fuel requirements.</p>
  <h3>Visit a moon</h3><p>Once in a low prograde orbit, choose Explore moons, select a destination and begin a guided transfer. Your ship spends fuel on departure and capture.</p><p>Time warp reaches 25× under power and 5,000× while coasting in space. Drag to orbit the vehicle. Press 0 to reset the view. On the map, the orange arrow shows where your ship points. A dot means the nose faces you and a cross means it faces away. Select a world or vehicle to follow it. Double-click to frame it closely. Backspace returns to your ship. Pan or press Following to release the camera. Traffic hides or shows other objects. Drag or press the arrow keys to rotate the map in 3D. Hold Shift to pan. Middle-drag and two-finger drag also pan. Scroll or pinch to zoom. The compass returns to a top-down view. Worlds and their orbits share one scale. Hollow markers locate tiny worlds. Point at a marker and scroll in to follow it. Use the sun icon to look toward Sol. Guided transfers require a low prograde orbit in the planetary plane.</p>
  <h3>Flight records</h3><p>Highest altitude &nbsp; ${dist(s.best)}<br>Worlds orbited &nbsp; ${s.orbits.map((id) => s.bodies[id].name).join(', ') || 'None yet'}</p>
  ${button('close', 'Got it', 'Got it', 'primary wide')}`,
    )
  }
  function finish() {
    const f = required(s.f)
    const speed = surfaceMotion(f, measure(f)).v
    if (!f.end) return
    const advice: Record<string, string> = {
      Impact:
        impactAdvice(f) ??
        (f.peak < 500
          ? 'Check liftoff thrust and keep the engines running until you have clearance.'
          : f.achieved
            ? 'Slow down relative to the ground. Check recovery gear before descent.'
            : 'Raise the low point above the atmosphere. Burn along your velocity near apoapsis.'),
      'Thermal failure': 'Try a shallower entry. Reduce speed before reaching dense air.',
      'Structural failure':
        f.q > 100000
          ? 'Throttle down in dense air and keep the nose aligned with the airflow.'
          : 'Reduce throttle as the tanks empty to limit acceleration.',
      'Landing gear failure':
        'Land upright and reduce vertical speed and sideways drift. A heavy lander can bottom out the suspension.',
      'Soft landing': 'Deploy landing gear for a controlled touchdown.',
      'Lost in atmosphere': 'Raise periapsis before the next close approach.',
    }
    dialog(
      f.end,
      `
    <p>${escapeText(s.name)} · ${f.b.name} · T+ ${time(f.t)}</p>
    <section>${row(MoveUp, 'Peak altitude', dist(f.peak))}${row(Gauge, 'Final surface speed', num(speed, 1), 'm/s')}${row(Flame, 'Peak temperature', num(f.peakHeat), 'K')}${row(Gauge, 'Peak load', num(f.peakG, 1), 'g')}</section>
    ${f.touchdown?.damage?.length ? '<p class="impactLog">Lost · ' + f.touchdown.damage.map((d) => escapeText(d.name) + ' (' + num(d.speed, 1) + ' m/s)').join(' → ') + '</p>' : ''}
    ${s.pilot === 'manual' ? '' : '<p>' + (advice[f.end] ?? 'Review the vehicle and staging plan before launch.') + '</p>'}
    <div class="choices">${button('restart', 'Return to launchpad', 'Launchpad', 'soft')}${button('retry', 'Retry launch', 'Retry', 'soft')}${button('revise', 'Return to assembly', 'Edit vehicle', 'primary')}</div>
    ${s.career ? '<div id="testReport"></div>' + button('researchAfterFlight', 'Research', 'Research · ' + s.lab.balance + ' science', 'wide ' + (research(s.lab)?.ready ? 'primary' : 'soft')) : ''}
    ${button('afterCrash', 'Open fleet', 'Fleet · F', 'soft wide')}`,
      'end',
    )
    if (s.career) mount(element(TestReport, { f }), $('#testReport'))
  }

  return { program, settings, guide, finish }
}
