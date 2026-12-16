import type { AppState } from '../app/profile.ts'
import type { Vessel as Ship } from '../fleet/registry.ts'
import type { ComponentChildren } from 'preact'
import { useState } from 'preact/hooks'
import { Boxes, ChevronRight, Compass, MapPin, Orbit, Plus, Radar, Rocket, RotateCcw, X } from 'lucide'
import { canPlan } from '../flight/maneuvers.ts'
import { canExchange } from '../fleet/rendezvous.ts'
import { measure, stats, system } from '../flight/sim.ts'
import { B, Icon, dist, num, periapsis, time } from './components.tsx'
import { planetImage } from './hangar.tsx'

const status = {
  coast: 'In orbit',
  transit: 'In transit',
  ballistic: 'Coasting',
  surface: 'Landed',
  docked: 'Docked',
  suspended: 'Suspended',
  impact: 'Impact course',
  lost: 'Lost',
  recovered: 'Recovered',
  retired: 'Retired',
}
const archived = (entry: Ship) => ['lost', 'recovered', 'retired'].includes(entry.mode)
const serial = (entry: Ship) => String(entry.number).padStart(2, '0')

function Readout({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <div>
      <small>{label}</small>
      <strong>{children}</strong>
    </div>
  )
}

function FlightLog({ entry, s }: { entry: Ship; s: AppState }) {
  const history = entry.history ?? []
  return (
    <>
      <div class="tsLogTitle">Mission log</div>
      {history.some((event) => event.checkpoint) && (
        <p class="tsNote">Resuming an event starts a separate flight and keeps this mission intact.</p>
      )}
      {history.length ? (
        <ol class="tsLog">
          {history
            .map(({ text, t, body, checkpoint }, i) => (
              <li key={i}>
                <div>
                  <small>
                    {s.bodies[body]?.name} · T+ {time(t)}
                  </small>
                  <span>{text}</span>
                </div>
                {checkpoint && (
                  <B class="soft" a={'revisit-' + entry.id + '-' + i} i={RotateCcw} size={14}>
                    Resume from here
                  </B>
                )}
              </li>
            ))
            .reverse()}
        </ol>
      ) : (
        <p class="tsNote">No events recorded yet.</p>
      )}
    </>
  )
}

function Vessel({ s, entry, active, now }: { s: AppState; entry: Ship; active: boolean; now: number }) {
  const { id, name, checkpoint, mode } = entry
  const sameScale = checkpoint.scale === s.scale
  const bodies = sameScale ? s.bodies : system(checkpoint.scale, checkpoint.rotation, checkpoint.offset)
  const f = active && s.f ? s.f : { ...checkpoint.flight, b: bodies[checkpoint.flight.body] }
  const m = measure(f)
  const remaining = stats(f.stages).dv
  const partner =
    !active &&
    sameScale &&
    mode === 'coast' &&
    s.f &&
    canPlan(s.f) &&
    !s.f.node &&
    f.b === s.f.b &&
    s.owned.find((ship) => ship.id === id)
  const ended = archived(entry)
  const elapsed =
    !active && !ended && mode !== 'suspended' && mode !== 'impact'
      ? Math.max(0, now - (entry.savedAt ?? now))
      : 0
  const orbital = f.orbit && !f.landed && !f.end
  const canLocate = !ended && sameScale
  return (
    <>
      <div class="tsHero">
        <img src={planetImage(f.b)} alt="" />
        <small>
          Flight {serial(entry)} &nbsp; / &nbsp; {active ? 'Active' : status[mode]}
        </small>
        <h2>{name}</h2>
        <div>
          <Icon i={f.landed ? MapPin : Orbit} size={16} />
          {f.b.name} &nbsp; · &nbsp; T+ {time(f.t + elapsed)}
        </div>
      </div>
      <div class="tsDetails">
        <div class="tsData">
          {orbital ? (
            <>
              <Readout label="Apoapsis">{dist(m.ap)}</Readout>
              <Readout label="Periapsis">{periapsis(m)}</Readout>
            </>
          ) : (
            <>
              <Readout label="Peak altitude">{dist(f.peak)}</Readout>
              <Readout label="Samples">{f.samples.length}</Readout>
            </>
          )}
          <Readout label="Δv left">{num(remaining)} m/s</Readout>
        </div>
        <div class="tsActions">
          {!ended && (
            <B a={'take-' + id} class="primary" i={Rocket}>
              {active ? 'Back to flight' : 'Fly vessel'}
            </B>
          )}
          {partner && (
            <B a={'visit-' + id} class="soft" i={Radar}>
              {canExchange(s.f, partner) ? 'Transfer fuel' : 'Rendezvous'}
            </B>
          )}
          {canLocate && (
            <B a={'locate-' + id} i={Orbit} class="soft">
              Show on map
            </B>
          )}
          <B a={'repeat-' + id} class={ended ? 'primary' : 'soft'} i={Boxes}>
            Reuse design
          </B>
        </div>
        {!active && mode === 'impact' && (
          <p class="tsNote">
            Impact course at {dist(m.alt)} altitude. Flight paused. Take control to brake, or resume from an
            earlier event.
          </p>
        )}
        {!ended && !active && mode === 'suspended' && (
          <p class="tsNote">Flight paused. Take control to continue from this point.</p>
        )}
        {!sameScale && (
          <p class="tsNote">
            This mission uses {checkpoint.scale === 'full' ? 'full size' : checkpoint.scale + '× scale'}. Its
            orbit is on a different map.
          </p>
        )}
        {mode === 'transit' && checkpoint.flight.transfer && (
          <p class="tsNote">
            En route to {bodies[checkpoint.flight.transfer.target].name}. Guidance continues through approach
            and capture while you fly other vessels.
          </p>
        )}
        <FlightLog entry={entry} s={s} />
      </div>
    </>
  )
}

export function Tracking({ s, entries, activeId }: { s: AppState; entries: Ship[]; activeId?: string }) {
  const [selection, choose] = useState(activeId)
  const [archive, showArchive] = useState(entries.length > 0 && entries.every(archived))
  const group = entries.filter((entry) => archived(entry) === archive)
  const selected = group.find((entry) => entry.id === selection) ?? group[0]
  const now = entries.reduce((latest, entry) => Math.max(latest, entry.savedAt ?? 0), 0)
  const fleetCount = entries.filter((entry) => !archived(entry)).length
  return (
    <div class="tracking">
      <div class="tsHead">
        <Icon i={Radar} size={24} />
        <h2>Tracking station</h2>
        <B a="close" i={X} label="Close tracking station" />
      </div>
      <div class="tsSplit">
        <div class="tsSide">
          <div class="tsTabs">
            <button type="button" aria-pressed={!archive} onClick={() => showArchive(false)}>
              Fleet <b>{fleetCount}</b>
            </button>
            <button type="button" aria-pressed={archive} onClick={() => showArchive(true)}>
              Archive <b>{entries.length - fleetCount}</b>
            </button>
          </div>
          <div class="tsList">
            {group.map((entry) => {
              const world = s.bodies[entry.checkpoint.flight.body]
              const active = entry.id === activeId
              return (
                <button
                  type="button"
                  key={entry.id}
                  onClick={() => choose(entry.id)}
                  aria-pressed={selected === entry}
                  class={active ? 'tsLive' : ''}
                >
                  <img src={planetImage(world)} alt="" />
                  <div>
                    <strong>{entry.name}</strong>
                    <small>
                      {serial(entry)} · {world.name} · {active ? 'Active' : status[entry.mode]}
                    </small>
                  </div>
                  <Icon i={ChevronRight} size={16} />
                </button>
              )
            })}
          </div>
        </div>
        <div class="tsMain" key={selected?.id ?? String(archive)}>
          {selected ? (
            <Vessel s={s} entry={selected} active={selected.id === activeId} now={now} />
          ) : (
            <div class="tsEmpty">
              <img alt="" src={planetImage(s.bodies[s.site])} />
              <h2>{archive ? 'Flight archive' : 'Your first flight'}</h2>
              <p>
                {archive
                  ? 'Finished flights will appear here. Return to a recorded event or reuse a vehicle design.'
                  : 'Launch a ship, then come back here to build another. Ships in stable orbits keep coasting while you fly.'}
              </p>
              {archive ? (
                <button class="soft" onClick={() => showArchive(false)}>
                  View fleet
                </button>
              ) : (
                <B class="soft" a="spaceCenter" i={Rocket}>
                  Go to launchpad
                </B>
              )}
            </div>
          )}
        </div>
      </div>
      <div class="tsFoot">
        {activeId != null ? (
          <B a="spaceCenter" i={Rocket}>
            Space center
          </B>
        ) : (
          <B a="missions" i={Compass}>
            Training
          </B>
        )}
        {activeId != null && (
          <small>
            {s.f?.node?.armed
              ? 'Switching cancels the armed burn. Your ship will coast.'
              : 'Switch vessels with [ and ]. Your flight is saved.'}
          </small>
        )}
        <B class="primary" a="newCraft" i={Plus}>
          New craft
        </B>
      </div>
    </div>
  )
}
