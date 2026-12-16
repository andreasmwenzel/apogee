import type { AppState } from '../app/profile.ts'
import type { Part } from '../vehicle/parts.ts'
import { isSlot, parts, groups, paintNames, paints, available } from '../vehicle/parts.ts'
import { surfaceHost, hardware, quickPoint, place } from '../vehicle/assembly.ts'
import { canopyIcon } from './staging.tsx'
import {
  Unlink,
  Check,
  Flame,
  Rocket,
  RotateCcw,
  Orbit,
  Box,
  Satellite,
  Triangle,
  Cylinder,
  GripVertical,
  X,
  Search,
  RadioTower,
  Camera,
  Battery,
  Sun,
  Package,
  Radio,
  Lightbulb,
  Grid3x3,
  HardDrive,
} from 'lucide'
import { B, Icon } from './components.tsx'
import { tier } from '../progress/program.ts'
import { draftPerformance } from '../flight/propulsion.ts'

export const symbols = {
  chute: canopyIcon,
  separator: Unlink,
  pod: Box,
  tank: Cylinder,
  engine: Flame,
  boost: Rocket,
  fins: Triangle,
  upper: Orbit,
  utility: Satellite,
}
const attachments = {
  rcs: Flame,
  wheel: RotateCcw,
  rod: RadioTower,
  lens: Camera,
  solar: Sun,
  bay: Package,
  dish: Radio,
  lamp: Lightbulb,
  box: Battery,
  grid: Grid3x3,
}
function Mini({ part }: { part: Part }) {
  const i = part.index,
    key = part.slot + i
  const metallic = 'url(#metal' + key + ')',
    dark = '#253247',
    orange = '#ff743f'
  return (
    <svg width="43" height="46" viewBox="0 0 44 48" aria-hidden="true">
      <defs>
        <linearGradient id={'metal' + key}>
          <stop stop-color="#63738e" />
          <stop offset=".52" stop-color="#fbfaf1" />
          <stop offset="1" stop-color="#9aaabe" />
        </linearGradient>
      </defs>
      {part.slot === 'chute' ? (
        <g stroke="#ffe2be" stroke-width="1.2">
          <path d="M3 23Q5 3 22 3T41 23Z" fill={part.radial ? '#3589e6' : part.drogue ? '#ffc048' : orange} />
          <path d="M14 23Q15 5 22 3Q29 5 30 23Z" fill="#fff2d9" />
          <path d="M3 23L20 40L14 23M30 23L24 40L41 23" fill="none" />
          <rect x="17" y="38" width="10" height="7" rx="2" fill={metallic} />
        </g>
      ) : part.slot === 'separator' ? (
        <g transform={part.radial ? 'rotate(90 22 24)' : ''}>
          <rect x="3" y="14" width="38" height="20" rx="4" fill={metallic} />
          <path d="M3 19H41V29H3Z" fill={dark} />
          {[6, 16, 26].map((x) => (
            <path d={'M' + x + ' 28l5-8h6l-5 8Z'} fill={i === 2 ? '#7ef0d1' : '#ffc354'} />
          ))}
        </g>
      ) : part.slot === 'pod' ? (
        <g transform={'translate(0 ' + (13 - part.length * 10) + ')'}>
          <path d={part.probe ? 'M8 36V20Q8 4 22 4T36 20V36Z' : 'M7 36L17 7H27L37 36Z'} fill={metallic} />
          <path d="M12 19H32L34 25H10Z" fill={dark} />
          <path d="M7 35H37V39H7Z" fill={orange} />
        </g>
      ) : part.slot === 'engine' ? (
        <>
          <rect x="9" y="7" width="26" height="11" fill={metallic} />
          <path d="M11 15H33V20H11Z" fill={orange} />
          {Array.from({ length: Math.min(3, part.bells) }, (_, j) => (
            <g transform={part.bells > 1 ? 'translate(' + j * 11 + ' 9) scale(.5 .75)' : ''}>
              <path d="M16 19H28L36 40H8Z" fill={metallic} />
              <path d="M9 36H35L36 40H8Z" fill="#566377" />
            </g>
          ))}
        </>
      ) : ['tank', 'upper'].includes(part.slot) ? (
        <g transform={'translate(0 ' + (i % 3) * 2 + ')'}>
          <rect x="10" y="5" width="24" height="36" rx="4" fill={metallic} />
          <path d="M10 9H34V14H10Z" fill={orange} />
          <path d="M10 33H34V38H10Z" fill={dark} />
          {part.slot === 'upper' && <path d="M18 38H26L30 45H14Z" fill="#718198" />}
        </g>
      ) : part.slot === 'fins' && i ? (
        <>
          <path d={'M9 6L' + (28 + part.width * 6) + ' 32V40H9Z'} fill={metallic} />
          <path d="M9 5L15 12V40H9Z" fill={orange} />
        </>
      ) : part.slot === 'boost' && i ? (
        <>
          {[5, 24].map((x) => (
            <g transform={'translate(' + x + ' 3)'}>
              <path d="M0 14L7 1L14 14V38H0Z" fill={metallic} />
              <path d="M0 14L7 1L14 14Z M0 30H14V35H0Z" fill={orange} />
            </g>
          ))}
        </>
      ) : (
        <g transform="translate(9 11)" stroke="#d7eeff">
          <Icon i={part.slot === 'utility' ? attachments[part.shape] || HardDrive : X} size={26} />
        </g>
      )}
    </svg>
  )
}
const all = available()

export function PartLibrary({ s, stats }: { s: AppState; stats: ReturnType<typeof draftPerformance> }) {
  const fitted = hardware(s.config)
  const list = s.search
    ? all.filter((p) => (p.name + ' ' + groups[p.slot]).toLowerCase().includes(s.search.toLowerCase()))
    : [...parts[s.category]]
  if (s.career) list.sort((a, b) => a.tier - b.tier)
  return (
    <div class="panel library">
      <div class="title">
        <h2>
          Parts{' '}
          <small>
            {s.career ? available(tier(s)).length + '/' : ''}
            {all.length}
          </small>
        </h2>
        <B a="defaults" label="Clear vehicle" i={RotateCcw} />
      </div>
      <label class="search">
        <Icon i={Search} size={15} />
        <input
          type="search"
          value={s.search}
          id="search"
          aria-label="Find a part"
          placeholder="Find a part"
        />
      </label>
      <div class="shelf">
        <div class="categories">
          {Object.entries(groups).map(([k, title]) => (
            <B
              a={'category-' + k}
              class={!s.search && s.category === k ? 'active' : ''}
              i={isSlot(k) ? symbols[k] : undefined}
              label={title}
            >
              {title}
            </B>
          ))}
        </div>
        <div class="inventory" key={s.category}>
          {list.map((p) => {
            const on = fitted.includes(p)
            const next =
              stats &&
              s.career &&
              !on &&
              p.tier <= tier(s) &&
              place(s.config, p, quickPoint(s.config, p), s.symmetry)
            const alt = next ? draftPerformance(next, s.bodies[s.site]) : null
            const change = (n: number, d: number) => (n > 0 ? '+' : '') + n.toFixed(d)
            return (
              <B
                key={p.id}
                disabled={p.tier > tier(s)}
                data-part={p.id}
                a={'fit-' + p.id}
                class={on ? 'installed' : ''}
                label={
                  p.name +
                  ' · Tier ' +
                  p.tier +
                  ' · Impact limit ' +
                  p.impact +
                  ' m/s' +
                  ('seaIsp' in p && p.seaIsp
                    ? ' · Isp ' + Math.round(p.seaIsp) + ' s sea level / ' + p.isp + ' s vacuum'
                    : '') +
                  (p.slot === 'pod' ? ' · ' + p.torque / 1000 + ' kN·m wheels · ' + p.battery + ' EC' : '') +
                  (surfaceHost('upper', p)
                    ? ' · Mount on a tank or orbital stage'
                    : ' · Drag to mount or click to fit')
                }
              >
                <Mini part={p} />
                <span>
                  <strong>{p.name}</strong>
                  <small>{p.tier > tier(s) ? 'Research tier ' + p.tier : p.info}</small>
                  {alt && stats && (
                    <small class="delta">
                      {change(alt.dv - stats.dv, 0)} m/s · {change(alt.ratio - stats.ratio, 2)} TWR
                    </small>
                  )}
                </span>
                <span class="grip">
                  <Icon i={on ? Check : GripVertical} size={14} />
                </span>
              </B>
            )
          })}
          {!list.length && <p>No matching parts</p>}
        </div>
      </div>
      <div class="paints">
        {paints.map((p, i) => (
          <B a={'paint-' + i} class={s.config.paint === i ? 'on' : ''} label={paintNames[i]}>
            <i style={{ background: p }}>{i === s.config.paint && <Icon i={Check} size={14} />}</i>
          </B>
        ))}
      </div>
    </div>
  )
}
