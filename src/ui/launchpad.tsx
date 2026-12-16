import { vesselStatus } from './vessel-status.ts'
import type { AppState } from '../app/profile.ts'
import type { MoveStage } from '../app/controllers.ts'
import { Progress } from './research.tsx'
import { StageToggle } from './staging.tsx'
import {
  Footprints,
  Mountain,
  Wrench,
  ClipboardList,
  ChevronUp,
  ChevronDown,
  MapPin,
  Rocket,
  Orbit,
  Satellite,
} from 'lucide'
import { flightModes } from '../flight/coach.ts'
import { Conditions } from './light.tsx'
import { orbitTarget } from '../flight/sim.ts'
import { B, Icon, num, Zoom, dist } from './components.tsx'
import { crewed } from '../vehicle/parts.ts'
import { draftPerformance } from '../flight/propulsion.ts'
import { VehicleSummary } from './vehicle-summary.tsx'
import { planetImage } from '../render/worlds.ts'

export function Pad({ s, moveStage }: { s: AppState; moveStage: MoveStage }) {
  const b = s.bodies[s.site],
    stats = draftPerformance(s.config, b),
    canExit = stats && crewed(s.config)
  return (
    <>
      <Conditions s={s} />
      {!s.count && !s.conditions && <StageToggle s={s} moveStage={moveStage} stats={stats} />}
      {!s.count && !s.conditions && s.hangarFlights?.length > 0 && (
        <section class="padFleet panel">
          <B a="tracking" i={Satellite}>
            Fleet · {s.hangarFlights.length}
            <kbd>F</kbd>
          </B>
          {s.hangarFlights.slice(0, 3).map(({ id, name, mode, checkpoint }) => {
            const body = s.bodies[checkpoint.flight.body]
            return (
              <B key={id} a={'take-' + id} label={'Fly ' + name}>
                <img alt="" src={planetImage(body)} />
                <span>
                  {name}
                  <small>
                    {body.name} · {mode === 'suspended' ? 'Paused' : vesselStatus[mode]}
                  </small>
                </span>
              </B>
            )
          })}
        </section>
      )}

      {!s.count && (
        <B a="flightPlan" class="openPlan group" i={ClipboardList}>
          Flight plan
        </B>
      )}
      <div class={'panel vehicle ' + (s.details ? 'expanded' : '')}>
        <div class="designation">
          <i /> {s.career ? 'Career' : 'Sandbox'} / Vehicle
        </div>
        <VehicleSummary s={s} stats={stats} />
        <B a="build" i={Wrench} label="Edit vehicle" class="soft wide" disabled={!!s.count}>
          Edit vehicle
        </B>
        <B a="details" i={s.details ? ChevronUp : ChevronDown} label="Toggle specifications" class="toggle" />
      </div>
      {!s.count && !s.details && (
        <div class={'padCareer' + (s.career ? '' : ' free')}>
          {s.career && <Progress s={s} />}
          {!s.worlds && s.site === 2 && (
            <B a="fieldTrip" i={canExit ? Footprints : Mountain} class="fieldLink">
              {canExit ? 'EVA on Terra' : 'Explore Terra'}
            </B>
          )}
        </div>
      )}
      {!s.count && !s.career && (
        <B a="flightPlan" class="objective" label="Flight plan">
          <Icon i={Orbit} size={23} />
          <span>
            <small>{Object.entries(flightModes).find(([key]) => key === s.pilot)?.[1]}</small>
            {s.pilot === 'manual'
              ? b.H
                ? 'Atmosphere · ' + dist(b.H)
                : 'Gravity · ' + num(b.gravity, 2) + ' m/s²'
              : b.name + ' orbit · ' + dist(orbitTarget(b, s.config))}
          </span>
        </B>
      )}
      <div class="dock">
        <B a="map" label="Choose launch site" class="location">
          <img src={planetImage(b)} alt="" />
          <span>
            <strong>
              {b.name}
              <Icon i={ChevronDown} size={16} />
            </strong>
            <small>
              <Icon i={MapPin} size={14} />
              {b.id === 2 ? 'Meridian Spaceport' : b.name + ' Outpost'}
            </small>
          </span>
        </B>
        {!stats ? (
          <B a="build" i={Wrench} class="primary launch">
            Assembly
          </B>
        ) : s.count ? (
          <B a="cancel" class="soft launch">
            Cancel launch
          </B>
        ) : (
          <B
            a="launch"
            label="Launch"
            i={Rocket}
            size={24}
            class="primary launch"
            disabled={stats.ratio <= 1}
          >
            Launch <kbd>SPACE</kbd>
          </B>
        )}
        <Zoom s={s} />
      </div>
      {s.count > 0 && (
        <div class="counter" key={Math.ceil(s.count / 60)}>
          {Math.ceil(s.count / 60)}
        </div>
      )}
    </>
  )
}
