import { useState } from 'preact/hooks'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Copy,
  Earth,
  FastForward,
  Globe,
  Lock,
  Orbit,
  Pause,
  Play,
  Plus,
  Radio,
  Rocket,
  Save,
  Users,
  X,
} from 'lucide'
import { crew } from '../crew.ts'
import { planets } from '../world/system.ts'
import { Icon } from '../ui/components.tsx'
import { speeds, type Room, type Ship, type World } from './types.ts'
import './panel.css'

export interface PanelProps {
  me: string
  name: string
  worlds: World[]
  room?: Room
  error: string
  disconnected: boolean
  code: string
  busy: boolean
  act: (type: string, data?: Record<string, unknown>) => void
}
const date = (seconds: number) =>
  new Date(seconds * 1000).toISOString().slice(0, 19).replace('T', ' ') + ' UTC'
const speed = (n: number) =>
  n === 1000000 ? '1M×' : n >= 1000 ? (n / 1000).toLocaleString('en-US') + 'k×' : n + '×'
function Field({
  title,
  placeholder,
  submit,
  label,
  max = 32,
  value = '',
  secret = false,
}: {
  title: string
  placeholder: string
  submit: (value: string) => void
  label: string
  max?: number
  value?: string
  secret?: boolean
}) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        const input = e.currentTarget.querySelector('input')
        if (input?.value.trim()) submit(input.value.trim())
      }}
    >
      {secret ? (
        <input
          type="password"
          aria-label={title}
          required
          maxLength={max}
          placeholder={placeholder}
          autoComplete="off"
        />
      ) : (
        <input
          type="text"
          aria-label={title}
          required
          maxLength={max}
          placeholder={placeholder}
          defaultValue={value}
          autoComplete="off"
        />
      )}
      <button class="w-primary">
        {label}
        <Icon i={ArrowRight} size={15} />
      </button>
    </form>
  )
}
function CopyField({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div class="w-line">
      <input readOnly value={value} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
      <button
        onClick={async (e) => {
          const input = e.currentTarget.previousElementSibling
          try {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
          } catch {
            if (input instanceof HTMLInputElement) input.select()
          }
        }}
      >
        <Icon i={copied ? Check : Copy} />
        {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}
function Lobby({ me, name, worlds, code, act }: PanelProps) {
  return (
    <div class="w-grid">
      <div>
        <div class="w-kicker">
          <Icon i={Earth} /> Mission archives
        </div>
        <h1>Your worlds</h1>
        <p>Each world begins today. Fly solo or bring a crew. Ships stay here when the pilots leave.</p>
        {!me ? (
          <p>Connecting to the world server…</p>
        ) : !name ? (
          <div class="w-box">
            <h2>Choose a callsign</h2>
            <p>This pilot key stays in your browser. Back it up to fly from another device.</p>
            <Field
              title="Callsign"
              placeholder="Callsign"
              label="Continue"
              submit={(name) => act('name', { name })}
            />
          </div>
        ) : (
          <>
            <Field
              title="World name"
              placeholder="Name a new world"
              submit={(name) => act('create', { name })}
              label="Create world"
            />
            <div class="w-list">
              {worlds.map((world) => (
                <button class="w-item" key={world.id} onClick={() => act('open', { id: world.id })}>
                  <Icon i={world.owner === me ? Earth : Users} size={23} />
                  <span>
                    <strong>{world.name}</strong>
                    <small>
                      {world.owner === me ? 'Owner' : 'Guest'} · {date(world.time)}
                    </small>
                  </span>
                  <Icon i={ArrowRight} />
                </button>
              ))}
            </div>
          </>
        )}
      </div>
      <div>
        {name && (
          <>
            <div class="w-box">
              <h2>
                <Icon i={Users} /> Join a crew
              </h2>
              <p>Enter your host’s invite while their session is open.</p>
              <Field
                title="World invite"
                placeholder="Invite link or code"
                max={2048}
                value={code}
                label="Join"
                submit={(value) => act('join', { code: value.split('#').pop() })}
              />
            </div>
            <button class="w-item w-atlas" onClick={() => act('atlas')}>
              <Icon i={Orbit} size={28} />
              <span>
                <strong>Flight atlas</strong>
                <small>Explore shared trajectories</small>
              </span>
              <Icon i={ArrowRight} />
            </button>
          </>
        )}
        {!!me && (
          <details class="w-box">
            <summary>Pilot key &amp; recovery</summary>
            <p>
              Keep this key private. Anyone with it can control your worlds. Clearing browser data removes
              your local key.
            </p>
            <CopyField label="Pilot key" value={localStorage.getItem('apogee-pilot') ?? ''} />
            <h3>Switch pilot</h3>
            <p>Back up the key above first. This replaces the key in this browser.</p>
            <Field
              title="Restore pilot key"
              placeholder="Paste saved key"
              secret
              max={64}
              label="Restore"
              submit={(key) => act('restore', { key })}
            />
          </details>
        )}
      </div>
    </div>
  )
}
function Formation({ mine, ship, act }: { mine: Ship; ship: Ship; act: PanelProps['act'] }) {
  const [confirm, setConfirm] = useState(false)
  if (!mine.coasting || !ship.coasting || ship === mine || ship.body !== mine.body) return null
  const delta = ship.vector.map((v, i) => v - mine.vector[i])
  const range = Math.hypot(...delta.slice(0, 3)),
    speed = Math.hypot(...delta.slice(3))
  const max = Math.floor(Math.min(mine.fuel, ship.capacity - ship.fuel))
  const pair = { from: mine.id, ship: ship.id }
  return (
    <div class="w-formation">
      <span>
        {range > 1000 ? (range / 1000).toFixed(1) + ' km' : range.toFixed(1) + ' m'} away · {speed.toFixed(2)}{' '}
        m/s relative
      </span>
      {range <= 100 && speed < 1 ? (
        max > 0 ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              const kg = Number(e.currentTarget.querySelector('input')?.value)
              act('donate', { ...pair, kg })
            }}
          >
            <input
              type="number"
              aria-label={'Fuel to send to ' + ship.name}
              required
              min={1}
              max={max}
              placeholder={'Up to ' + max + ' kg'}
            />
            <button>Send fuel</button>
          </form>
        ) : (
          <small>No spare fuel or tank space</small>
        )
      ) : (
        <button
          onClick={() => {
            if (confirm) act('approach', pair)
            setConfirm(!confirm)
          }}
        >
          {confirm ? 'Arm three burns' : 'Rendezvous'}
        </button>
      )}
    </div>
  )
}
function Console({ room: r, me, act }: PanelProps & { room: Room }) {
  const host = r.owner === me
  const mine = r.ships.find((s) => s.pilot === me)
  const [tab, select] = useState('Fleet')
  const [rate, setRate] = useState(5)
  const [confirm, setConfirm] = useState('')
  const count = r.pilots.filter((p) => p.online).length
  const canLaunch = r.pilots.find((p) => p.id === me)?.launch
  function confirmed(id: string, fn: () => void) {
    if (confirm !== id) return setConfirm(id)
    setConfirm('')
    fn()
  }
  return (
    <>
      <div class="w-grid">
        <div>
          <div class="w-kicker">
            <Icon i={r.hosting ? Radio : Lock} />
            {r.hosting ? 'Hosting · ' + count + ' / ' + r.capacity : 'Solo world'} · {host ? 'Host' : 'Guest'}
          </div>
          <h1>{r.name}</h1>
          <time>{date(r.time)}</time>
          <div class="w-line w-speeds">
            {host ? (
              <>
                <button class="w-primary" onClick={() => act('clock', { rate: r.paused ? r.rate : 0 })}>
                  <Icon i={r.paused ? Play : Pause} />
                  {r.paused ? 'Resume' : 'Pause'}
                </button>
                {speeds.map((rate) => (
                  <button aria-pressed={r.rate === rate} onClick={() => act('clock', { rate })}>
                    {speed(rate)}
                  </button>
                ))}
              </>
            ) : (
              <>
                <b>{r.paused ? 'Paused' : speed(r.rate)}</b>
                <select
                  aria-label="Requested warp"
                  value={rate}
                  onChange={(e) => setRate(Number(e.currentTarget.value))}
                >
                  {[0, ...speeds].map((n) => (
                    <option value={n}>{n ? speed(n) : 'Pause'}</option>
                  ))}
                </select>
                <button onClick={() => act('request', { rate })}>Request change</button>
              </>
            )}
          </div>
          <p>
            {host
              ? 'Only you control time. Flight conditions can limit warp. Leaving freezes this world.'
              : 'The host controls time. Your ship stays here when you leave.'}
          </p>
          {!r.paused && r.effective !== r.rate && (
            <p>
              Running at {speed(r.effective)} until flight conditions allow {speed(r.rate)}.
            </p>
          )}
          {r.request && (
            <button onClick={() => act('dismiss')}>
              {r.request} <Icon i={X} />
            </button>
          )}
        </div>
        <div class="w-box w-tools">
          {mine && (
            <button class="w-primary" onClick={() => act('close')}>
              <Icon i={Rocket} />
              {mine.status === 'lost' ? 'View' : 'Fly'} {mine.name}
            </button>
          )}
          {mine ? (
            <button onClick={() => act('release')}>Leave controls · keep ship</button>
          ) : canLaunch ? (
            <button class="w-primary" onClick={() => act('assembly')}>
              <Icon i={Plus} /> Open assembly
            </button>
          ) : (
            <p>Waiting for the host to assign a ship or grant launch access.</p>
          )}
          <div class="w-line">
            <button onClick={() => act('map')}>
              <Icon i={Globe} /> Live map
            </button>
            <button onClick={() => act('atlas')}>
              <Icon i={Orbit} /> Flight atlas
            </button>
          </div>
        </div>
      </div>
      <div class="w-tabs">
        {['Fleet', 'Crew', ...(host ? ['History'] : [])].map((t) => (
          <button
            aria-pressed={t === tab}
            onClick={() => {
              select(t)
              setConfirm('')
            }}
          >
            {t}
          </button>
        ))}
      </div>
      {tab === 'Fleet' && (
        <>
          {!r.ships.length && <p>No launches yet. Open assembly to design the first ship.</p>}
          {r.ships
            .slice()
            .reverse()
            .map((ship) => {
              const live = !['retired', 'lost'].includes(ship.status)
              return (
                <div class="w-row" key={ship.id}>
                  <div>
                    <strong>{ship.name}</strong>
                    <small>
                      {planets[ship.body].name} · {ship.status} ·{' '}
                      {r.pilots.find((p) => p.id === ship.pilot)?.name ?? 'Unassigned'}
                    </small>
                  </div>
                  {host && live && (
                    <>
                      <select
                        aria-label={'Pilot for ' + ship.name}
                        value={ship.pilot ?? ''}
                        onChange={(e) =>
                          act('assign', { ship: ship.id, pilot: e.currentTarget.value || null })
                        }
                      >
                        <option value="">Unassigned</option>
                        {r.pilots.map((p) => (
                          <option value={p.id}>
                            {p.name}
                            {p.id === me ? ' (you)' : ''}
                          </option>
                        ))}
                      </select>
                      <select
                        aria-label={'Crew for ' + ship.name}
                        value={ship.crew}
                        onChange={(e) => act('crew', { ship: ship.id, crew: e.currentTarget.value })}
                      >
                        {crew.map((member) => (
                          <option value={member.id}>{member.name}</option>
                        ))}
                      </select>
                    </>
                  )}
                  <button onClick={() => act('export', { ship: ship.id })}>Save blueprint</button>
                  {host && live && (
                    <button
                      class="w-warn"
                      onClick={() => confirmed(ship.id, () => act('retire', { ship: ship.id }))}
                    >
                      {confirm === ship.id ? 'Confirm retirement' : 'Retire'}
                    </button>
                  )}
                  {mine && <Formation mine={mine} ship={ship} act={act} />}
                </div>
              )
            })}
        </>
      )}
      {tab === 'Crew' && (
        <>
          {host && (
            <div class="w-box">
              <button class="w-primary" onClick={() => act('host')}>
                <Icon i={Users} />
                {r.hosting ? 'End hosting' : 'Start hosting'}
              </button>
              <p>
                {r.hosting
                  ? 'This link admits spectators. Assign a ship in Fleet or allow new launches below. Removing a member changes the link.'
                  : 'A checkpoint is saved before guests can join. Returning members keep their access until removed.'}
              </p>
              {r.invite && (
                <CopyField
                  label="Session invite"
                  value={location.origin + location.pathname + '?worlds#' + r.invite}
                />
              )}
            </div>
          )}
          {r.pilots.map((p) => (
            <div class="w-row" key={p.id}>
              <div>
                <strong>
                  {p.name}
                  {p.id === me ? ' (you)' : ''}
                </strong>
                <small>
                  {p.online ? 'Online' : 'Offline'} ·{' '}
                  {p.id === r.owner ? 'Host' : p.launch ? 'Can launch' : 'Assignment only'}
                </small>
              </div>
              {host && p.id !== me && (
                <>
                  <button onClick={() => act('grant', { pilot: p.id })}>
                    {p.launch ? 'Revoke launches' : 'Allow launches'}
                  </button>
                  <button
                    class="w-warn"
                    onClick={() => confirmed(p.id, () => act('remove', { pilot: p.id }))}
                  >
                    {confirm === p.id ? 'Confirm removal' : 'Remove'}
                  </button>
                </>
              )}
            </div>
          ))}
        </>
      )}
      {tab === 'History' && host && (
        <>
          <div class="w-box">
            <h2>
              <Icon i={Orbit} /> Global atlas
            </h2>
            <p>
              Sharing includes all flight paths, world and ship names, launch dates and outcomes. Visitors can
              see your flights while in this world.
            </p>
            <button aria-pressed={r.shared} onClick={() => act('share')}>
              {r.shared ? 'Stop sharing' : 'Share flights with everyone'}
            </button>
          </div>
          <h2>
            <Icon i={Save} /> Checkpoints
          </h2>
          <p>
            Create a private branch to resume from a checkpoint. The original stays intact. We keep the latest
            12 manual, 6 periodic and 3 pre-hosting saves.
          </p>
          <Field
            title="Checkpoint name"
            placeholder="Checkpoint name"
            label="Save checkpoint"
            submit={(name) => act('save', { name })}
          />
          {r.saves.map((save) => (
            <div class="w-row" key={save.id}>
              <div>
                <strong>{save.name}</strong>
                <small>{date(save.time)}</small>
              </div>
              <button
                onClick={() =>
                  confirmed(save.id, () =>
                    act('branch', {
                      save: save.id,
                      name: r.name.slice(0, 20) + ' · Branch ' + (r.saves.length - r.saves.indexOf(save)),
                    }),
                  )
                }
              >
                {confirm === save.id ? 'Branch and exit' : 'Create branch'}
              </button>
            </div>
          ))}
        </>
      )}
    </>
  )
}
export function Panel(props: PanelProps) {
  const { room, act, error, disconnected, busy, name } = props
  return (
    <div class="w-shell">
      <div class="w-bar">
        <button onClick={() => act(room ? 'leave' : 'local')}>
          <Icon i={ArrowLeft} />
          {room ? 'Leave world' : 'Local game'}
        </button>
        <span>APOGEE</span>
        <span>{name}</span>
        {room && (
          <button aria-label="Close world panel" onClick={() => act('close')}>
            <Icon i={X} />
          </button>
        )}
      </div>
      {error && (
        <div class="w-error" role="alert">
          {error}
        </div>
      )}
      {disconnected ? (
        <button onClick={() => location.reload()}>Reconnect</button>
      ) : busy ? (
        <p>
          <Icon i={FastForward} /> Reading flight records…
        </p>
      ) : room ? (
        <Console {...props} room={room} />
      ) : (
        <Lobby {...props} />
      )}
    </div>
  )
}
