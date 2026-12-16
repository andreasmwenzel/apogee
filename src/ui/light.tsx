import type { AppState } from '../app/profile.ts'
import type { Body } from '../world/system.ts'

import {
  Sun,
  Sunrise,
  Sunset,
  Moon,
  Play,
  Pause,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Globe,
  Orbit,
  X,
  Focus,
} from 'lucide'
import { B, Icon, num, time } from './components.tsx'
import {
  terraFlux,
  coordinates,
  epochs,
  spinPeriod,
  sunlight,
  mapTime,
  launchSite,
} from '../world/ephemeris.ts'
import { period, canPlan } from '../flight/maneuvers.ts'
import { forecast } from '../world/forecast.ts'
import { rad } from '../flight/sim.ts'

const times = [
  ['dawn', 'Morning', Sunrise],
  ['noon', 'Noon', Sun],
  ['dusk', 'Evening', Sunset],
  ['night', 'Night', Moon],
] as const
const angle = (n: number) => num(Math.abs(n) / rad, 1) + '°'
export function Conditions({ s }: { s: AppState }) {
  if (s.count || s.site !== 2) return null
  const selected = times.find(([key]) => epochs[key] === s.offset) ?? times[0]
  const b = s.bodies[s.site],
    light = sunlight(s.bodies, b, 0, launchSite(b, 0))
  const h = Math.asin(light.y) / rad
  return (
    <div class={'conditions ' + (s.conditions ? 'open panel' : 'group')}>
      <B a="conditions" i={selected[2]} aria-expanded={!!s.conditions} label="Launch conditions">
        {selected[1]}
        <Icon i={s.conditions ? ChevronUp : ChevronDown} size={15} />
      </B>
      {s.conditions && (
        <>
          <div class="sunPath">
            <svg viewBox="0 -6 236 113" aria-hidden="true">
              <defs>
                <linearGradient id="arcLight">
                  <stop stop-color="#e97744" />
                  <stop offset=".5" stop-color="#ffdf9d" />
                  <stop offset="1" stop-color="#e97744" />
                </linearGradient>
              </defs>
              <path d="M8 72 Q118 -58 228 72" stroke="url(#arcLight)" stroke-width="1.6" fill="none" />
              <path d="M8 72 H228" stroke="#94a9c3" stroke-dasharray="3 4" opacity=".5" />
              <g
                transform={
                  'translate(' +
                  (118 - 110 * light.x) +
                  ' ' +
                  (72 - 65 * light.y * light.y * Math.sign(h)) +
                  ')'
                }
              >
                <circle r="11" fill="#ffe1aa" opacity=".15" />
                <circle r="5" fill="#ffdda0" />
              </g>
            </svg>
            <div>
              <span>Solar elevation</span>
              <strong>{num(h, 1)}°</strong>
            </div>
          </div>
          <div class="lightOptions">
            {times.map(([key, name, i]) => (
              <B a={'epoch-' + key} i={i} aria-pressed={s.offset === epochs[key]}>
                {name}
              </B>
            ))}
          </div>
          <small>
            Sets the planets’ starting positions around Sol. Your launch site stays fixed on Terra.
          </small>
        </>
      )}
    </div>
  )
}

export function PreviewClock({ s }: { s: AppState }) {
  if (s.worlds)
    return (
      <div class="previewClock group">
        <B a="worlds">
          World time ·{' '}
          {new Date((s.bodies[2].epoch ?? 0) * 1000).toISOString().slice(0, 19).replace('T', ' ')} UTC
        </B>
      </div>
    )
  return (
    <div class="previewClock group">
      <B
        a="previewPause"
        i={s.previewRate ? Pause : Play}
        label={s.previewRate ? 'Pause preview' : 'Play preview'}
      />
      <span title="Simulated time since launch. Preview resets when you leave the map.">
        Preview <b>+{time(s.previewTime)}</b>
      </span>
      {[1, 300, 1800].map((n) => (
        <B a={'preview-' + n} aria-pressed={s.previewRate === n}>
          {n}×
        </B>
      ))}
      <B a="previewReset" i={RotateCcw} label="Reset preview to launch" />
    </div>
  )
}
export function WorldClock({ s, b }: { s: AppState; b: Body }) {
  const t = mapTime(s)
  const pos = coordinates(b, t, sunlight(s.bodies, b, t))
  const rotation = spinPeriod(b)
  const showTrack = s.f?.b === b && canPlan(s.f) && s.grid
  return (
    <div class="worldClock">
      <div>
        <Icon i={Globe} size={15} />
        Rotation <b>{b.spin ? time(Math.round(rotation)) : 'Static'}</b>
      </div>
      <div>
        <Icon i={showTrack ? Orbit : Sun} size={15} />
        {showTrack && s.f ? (
          <>
            Turn per orbit<b>{angle(period(s.f) * b.spin)}</b>
          </>
        ) : (
          <>
            Solar longitude
            <b>
              {angle(pos.longitude)} {pos.longitude < 0 ? 'W' : 'E'}
            </b>
          </>
        )}
      </div>
    </div>
  )
}

export function SunStatus({ s }: { s: AppState }) {
  const f = s.f
  if (!f?.b.id) return null
  const light = sunlight(s.bodies, f.b, f.t, f)
  const day = light.visibility >= 0.5
  const status = light.visibility < 0.001 ? 'Eclipse' : light.visibility < 0.999 ? 'Penumbra' : 'Sunlit'
  return (
    <B
      a="lighting"
      class={'sunStatus ' + (day ? 'lit' : 'shadow')}
      i={day ? Sun : Moon}
      aria-expanded={!!s.lightPanel}
      label="Solar and orbital data"
    >
      <span>{status}</span>
      <Chevron s={s} />
    </B>
  )
}
function Chevron({ s }: { s: AppState }) {
  return <Icon i={s.lightPanel ? ChevronUp : ChevronDown} size={14} />
}
export function OrbitPanel({ s }: { s: AppState }) {
  const f = s.f
  if (!s.lightPanel || !f?.b.id) return null
  const geo = coordinates(f.b, f.t, f)
  const light = sunlight(s.bodies, f.b, f.t, f)
  const prediction = forecast(f)
  const next = prediction && prediction.pieces.length > 1 ? prediction.pieces[0] : null
  return (
    <div class="panel orbitPanel">
      <div class="title">
        <h2>{f.b.name}</h2>
        <B a="lighting" label="Close solar data" i={X} />
      </div>
      <div class="subpoint">
        {angle(geo.latitude)} {geo.latitude < 0 ? 'S' : 'N'} · {angle(geo.longitude)}{' '}
        {geo.longitude < 0 ? 'W' : 'E'}
      </div>
      <div class="lightReadout">
        <Icon i={light.visibility < 0.5 ? Moon : Sun} size={19} />
        <span>{light.occluder ? light.occluder.name + ' shadow' : 'Direct sunlight'}</span>
        <b>{num(light.visibility * 100)}%</b>
      </div>
      <div class="lightReadout">
        <Icon i={Sun} size={17} />
        Solar flux<b>{num(terraFlux * light.flux)} W/m²</b>
      </div>
      {prediction && (
        <>
          <div class="orbitSegments" aria-label="Sunlight and shadow over the next orbit">
            {prediction.pieces.map((p) => (
              <i
                class={p.day ? 'day' : 'night'}
                style={{ width: ((p.to - p.from) * 100) / prediction.duration + '%' }}
              />
            ))}
          </div>
          <div class="stripLabels">
            <span>Now</span>
            <span>+{time(prediction.duration)}</span>
          </div>
          <div class="lightReadout">
            <Icon i={Orbit} size={17} />
            {next ? (next.day ? 'Eclipse in' : 'Sunrise in') : 'No change this orbit'}
            <b>{next ? time(Math.ceil(next.to)) : ''}</b>
          </div>
        </>
      )}
      <small>
        {prediction
          ? 'Gold shows direct sunlight if you coast for one orbit.'
          : 'Eclipse forecasts appear in a stable parking orbit.'}
      </small>
      {!f.landed && s.view === 'pad' && (
        <B class="soft wide" a="faceSun" i={Focus} disabled={light.visibility < 0.01}>
          Look toward Sol
        </B>
      )}
    </div>
  )
}
