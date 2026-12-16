import type { Track } from './model.ts'
import { useMemo } from 'preact/hooks'
import { Pause, Play, SkipBack, SkipForward } from 'lucide'
import { B } from '../ui/components.tsx'
import { colors } from './draw.ts'
import { date, duration, stamp, timeOfDay } from './format.ts'
import { bodies, density } from './model.ts'

const speeds: [number | 'auto', string][] = [
  ['auto', 'Auto speed'],
  [1, 'Real speed'],
  [60, '1 min / s'],
  [600, '10 min / s'],
  [3600, '1 hour / s'],
  [86400, '1 day / s'],
  [864000, '10 days / s'],
]
const bins = 160

export function Timeline({
  tracks,
  selected,
  range: { from, to },
  zoomed,
  now,
  playing,
  speed,
  skip,
  onSeek,
  onPlay,
  onSpeed,
  onSkip,
  onZoom,
}: {
  tracks: Track[]
  selected?: Track
  range: { from: number; to: number }
  zoomed: boolean
  now: number
  playing: boolean
  speed: number | 'auto'
  skip: boolean
  onSeek: (t: number) => void
  onPlay: () => void
  onSpeed: (speed: number | 'auto') => void
  onSkip: (skip: boolean) => void
  onZoom: (zoomed: boolean) => void
}) {
  const length = to - from
  const bars = useMemo(() => {
    const count = density(tracks, from, to, bins),
      peak = Math.max(1, ...count)
    // A square root keeps single flights visible beside a busy launch window.
    return count
      .map((n, i) => (n ? `M${i + 0.1} 24h.8v-${(4 + 20 * Math.sqrt(n / peak)).toFixed(2)}h-.8z` : ''))
      .join('')
  }, [tracks, from, to])
  const inside = zoomed ? selected : undefined
  const stops = useMemo(
    () =>
      inside
        ? [inside.start, ...inside.arrivals.map(({ t }) => t), inside.end]
        : [from, ...tracks.map(({ start }) => start), to],
    [inside, tracks, from, to],
  )
  const slack = 1e-3
  const previous = stops.findLast((t) => t < now - slack),
    next = stops.find((t) => t > now + slack)
  const place = (t: number) => `${Math.min(100, Math.max(0, ((t - from) / length) * 100))}%`
  const brief = (t: number) => (length < 172800 ? `${date(t)}, ${timeOfDay(t)}` : date(t))
  return (
    <div class="atlasTime">
      <div class="atlasPlay">
        <B
          i={SkipBack}
          label={inside ? 'Previous stage' : 'Previous launch'}
          disabled={previous == null}
          onClick={() => previous != null && onSeek(previous)}
        />
        <B class="primary" i={playing ? Pause : Play} label={playing ? 'Pause' : 'Play'} onClick={onPlay} />
        <B
          i={SkipForward}
          label={inside ? 'Next stage' : 'Next launch'}
          disabled={next == null}
          onClick={() => next != null && onSeek(next)}
        />
      </div>
      <div class="atlasScrub">
        <div class="atlasStrip">
          {inside ? (
            <div class="atlasLeg" style={{ background: colors[inside.outcome] }} />
          ) : (
            <svg viewBox={`0 0 ${bins} 24`} preserveAspectRatio="none" aria-hidden="true">
              <path d={bars} />
            </svg>
          )}
          {!inside && selected && (
            <div
              class="atlasSpan"
              style={{
                left: place(selected.start),
                width: `${Math.max(0.3, ((selected.end - selected.start) / length) * 100)}%`,
              }}
            />
          )}
          {inside?.arrivals.map(({ t, body }) => (
            <span
              key={t}
              class={'atlasTick' + (t - from > length * 0.8 ? ' atlasTickEnd' : '')}
              style={{ left: place(t) }}
            >
              {bodies[body].name}
            </span>
          ))}
        </div>
        <input
          type="range"
          aria-label={inside ? 'Time in this flight' : 'World time'}
          aria-valuetext={stamp(now)}
          min={0}
          max={length}
          step="any"
          value={Math.min(length, Math.max(0, now - from))}
          style={{ '--atlas-at': place(now) }}
          onInput={(e) => onSeek(from + Number(e.currentTarget.value))}
        />
        <div class="atlasEnds">
          <span>{inside ? 'Launch' : brief(from)}</span>
          <span>{inside ? duration(length) : brief(to)}</span>
        </div>
      </div>
      <div class="atlasPace">
        {selected && selected.end > selected.start && (
          <div class="atlasScope" role="group" aria-label="Timeline range">
            <button type="button" aria-pressed={!zoomed} onClick={() => onZoom(false)}>
              All
            </button>
            <button type="button" aria-pressed={zoomed} onClick={() => onZoom(true)}>
              Flight
            </button>
          </div>
        )}
        <select
          aria-label="Playback speed"
          value={speed}
          onChange={(e) => {
            const { value } = e.currentTarget
            onSpeed(value === 'auto' ? value : Number(value))
          }}
        >
          {speeds.map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        {!inside && (
          <label class="atlasSkip">
            <input type="checkbox" checked={skip} onChange={(e) => onSkip(e.currentTarget.checked)} />
            Skip quiet periods
          </label>
        )}
      </div>
    </div>
  )
}
