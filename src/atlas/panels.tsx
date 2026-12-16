import type { Filter, Outcome, Track } from './model.ts'
import { useState } from 'preact/hooks'
import { ArrowRight, Crosshair, Maximize, Search, X } from 'lucide'
import { B, Icon } from '../ui/components.tsx'
import { colors } from './draw.ts'
import { clockOffset, date, distance, duration, stamp } from './format.ts'
import { bodies, locate } from './model.ts'

const outcomes: [Filter['outcome'], string][] = [
  ['all', 'All'],
  ['success', 'Successful'],
  ['active', 'In progress'],
  ['lost', 'Lost'],
  ['ended', 'Ended early'],
]
const statuses: Record<string, string> = {
  flying: 'In flight',
  lost: 'Lost',
  landed: 'Landed',
  docked: 'Docked',
  retired: 'Retired',
  orbit: 'In orbit',
}
const statusOf = ({ flight }: Track) => statuses[flight.status] ?? flight.status
const nameOf = (id: number | null | undefined) => (id == null ? undefined : bodies[id]?.name)

function Mark({ outcome }: { outcome: Outcome }) {
  return <i class={'atlasMark atlas-' + outcome} style={{ color: colors[outcome] }} aria-hidden="true" />
}
function Route({ track }: { track: Track }) {
  const origin = nameOf(track.samples[0]?.[1]),
    target = nameOf(track.flight.target)
  return (
    <span class="atlasRoute">
      {origin ?? 'No path recorded'}
      {target && target !== origin && (
        <>
          <Icon i={ArrowRight} size={13} />
          <span class="atlasSr">to</span>
          {target}
        </>
      )}
    </span>
  )
}

export function FlightList({
  tracks,
  shown,
  filter,
  selected,
  onFilter,
  onReset,
  onSelect,
  onHide,
}: {
  tracks: Track[]
  shown: Track[]
  filter: Filter
  selected?: Track
  onFilter: (filter: Filter) => void
  onReset: () => void
  onSelect: (track: Track) => void
  onHide: () => void
}) {
  const [order, setOrder] = useState('world')
  const [limit, setLimit] = useState(100)
  const targets = [...new Set(tracks.map(({ flight }) => flight.target))].toSorted(
    (a, b) => (a ?? 99) - (b ?? 99),
  )
  const worlds = [...new Set(tracks.map(({ flight }) => flight.world))].toSorted((a, b) => a.localeCompare(b))
  const key = ({ flight }: Track) => (order === 'real' ? flight.real : flight.launch)
  const sorted = shown.toSorted((a, b) => key(b) - key(a))
  const filtered = filter.outcome !== 'all' || filter.destination || filter.world || filter.query
  return (
    <div class="atlasSide">
      <div class="atlasSideHead">
        <strong>
          {filtered ? `${shown.length} of ${tracks.length}` : tracks.length}{' '}
          {tracks.length === 1 ? 'flight' : 'flights'}
        </strong>
        {filtered && (
          <button type="button" onClick={onReset}>
            Clear filters
          </button>
        )}
        <B i={X} label="Hide flight list" class="atlasHide" onClick={onHide} />
      </div>
      <div class="atlasFilters">
        <label class="atlasSearch">
          <Icon i={Search} size={16} />
          <input
            type="search"
            placeholder="Find a flight or world"
            aria-label="Find a flight or world"
            value={filter.query}
            onInput={(e) => onFilter({ ...filter, query: e.currentTarget.value })}
          />
        </label>
        <div class="atlasChips" role="group" aria-label="Outcome">
          {outcomes.map(([id, label]) => {
            const count = id === 'all' ? tracks.length : tracks.filter((t) => t.outcome === id).length
            if (!count && filter.outcome !== id) return null
            return (
              <button
                type="button"
                key={id}
                aria-pressed={filter.outcome === id}
                onClick={() => onFilter({ ...filter, outcome: id })}
              >
                {id !== 'all' && <Mark outcome={id} />}
                {label}
                <b>{count}</b>
              </button>
            )
          })}
        </div>
        <div class="atlasSelects">
          <label>
            <small>Destination</small>
            <select
              value={filter.destination}
              onChange={(e) => onFilter({ ...filter, destination: e.currentTarget.value })}
            >
              <option value="">Anywhere</option>
              {targets.map((id) => (
                <option key={String(id)} value={String(id ?? 'open')}>
                  {id == null ? 'None set' : (nameOf(id) ?? 'Unknown')}
                </option>
              ))}
            </select>
          </label>
          {worlds.length > 1 && (
            <label>
              <small>World</small>
              <select
                value={filter.world}
                onChange={(e) => onFilter({ ...filter, world: e.currentTarget.value })}
              >
                <option value="">All worlds</option>
                {worlds.map((world) => (
                  <option key={world} value={world}>
                    {world}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            <small>Newest by</small>
            <select value={order} onChange={(e) => setOrder(e.currentTarget.value)}>
              <option value="world">World time</option>
              <option value="real">Real time</option>
            </select>
          </label>
        </div>
      </div>
      <div class="atlasList">
        {sorted.slice(0, limit).map((track) => {
          const { flight, outcome } = track
          return (
            <button
              type="button"
              key={flight.id}
              aria-pressed={track === selected}
              onClick={() => onSelect(track)}
            >
              <Mark outcome={outcome} />
              <span>
                <strong>
                  {flight.name}
                  {flight.fork != null ? ' · Branch' : ''}
                </strong>
                <small>
                  <Route track={track} /> · {statusOf(track)}
                </small>
                <small>
                  {flight.world} · {date(key(track))}
                </small>
              </span>
            </button>
          )
        })}
        {sorted.length > limit && (
          <button type="button" class="atlasMore" onClick={() => setLimit(limit + 200)}>
            Show more flights
          </button>
        )}
      </div>
    </div>
  )
}

export function Inspector({
  track,
  now,
  following,
  onFit,
  onFollow,
  onClose,
}: {
  track: Track
  now: number
  following: boolean
  onFit: () => void
  onFollow: () => void
  onClose: () => void
}) {
  const { flight, samples, outcome } = track
  const place = locate(track, now),
    target = nameOf(flight.target)
  const offset = clockOffset(flight.launch, flight.real)
  const length = samples.at(-1)?.[0] ?? 0
  return (
    <div class="atlasInfo">
      <div class="atlasInfoHead">
        <div>
          <small>
            <Mark outcome={outcome} /> {statusOf(track)} · {flight.world}
          </small>
          <h2>{flight.name}</h2>
        </div>
        <B i={X} label="Close flight details" onClick={onClose} />
      </div>
      <dl class="atlasLive">
        <div>
          <dt>Mission time</dt>
          <dd>{place ? duration(Math.min(now, track.end) - flight.launch) : 'Not launched'}</dd>
        </div>
        {place && (
          <div>
            <dt>{place.body ? `Above ${bodies[place.body].name}` : 'From Sol'}</dt>
            <dd>
              {place.gap && '≈ '}
              {distance(
                Math.max(0, Math.hypot(place.x, place.y, place.z) - (place.body ? bodies[place.body].R : 0)),
              )}
            </dd>
          </div>
        )}
      </dl>
      {samples.length ? (
        <div class="atlasActions">
          <B class="primary" i={Crosshair} aria-pressed={following} onClick={onFollow}>
            {following ? 'Stop following' : 'Follow flight'}
          </B>
          <B class="soft" i={Maximize} onClick={onFit}>
            Whole path
          </B>
        </div>
      ) : (
        <p>No path was recorded for this flight.</p>
      )}
      <dl class="atlasFacts">
        {flight.fork != null && (
          <div>
            <dt>Branch began</dt>
            <dd>{stamp(flight.fork)}</dd>
          </div>
        )}
        <div>
          <dt>Launch, world time</dt>
          <dd>{stamp(flight.launch)}</dd>
        </div>
        <div>
          <dt>Launch, real time</dt>
          <dd>{stamp(flight.real)}</dd>
        </div>
        {offset && (
          <div>
            <dt>World clock</dt>
            <dd>{offset}</dd>
          </div>
        )}
        <div>
          <dt>Recorded</dt>
          <dd>{duration(length)}</dd>
        </div>
        {target && (
          <div>
            <dt>Destination</dt>
            <dd>
              {target}
              {track.visited.includes(flight.target ?? -1) ? ', reached' : ', not reached'}
            </dd>
          </div>
        )}
      </dl>
      {place?.gap && <p>Too few records here to show the exact orbit. The position is an estimate.</p>}
    </div>
  )
}
