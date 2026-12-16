import type { AtlasFlight } from '../worlds/types.ts'
import type { Filter, Track } from './model.ts'
import type { Hit } from './draw.ts'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks'
import { Globe, List, Maximize, Minus, Orbit, Plus, Rotate3d, X } from 'lucide'
import { B, Icon } from '../ui/components.tsx'
import { clamp } from '../flight/orbital-math.ts'
import { atlasCamera } from './camera.ts'
import { draw, pathOf } from './draw.ts'
import { date, timeOfDay } from './format.ts'
import { advance, bodies, homeFrame, locate, matches, prepare } from './model.ts'
import { FlightList, Inspector } from './panels.tsx'
import { Timeline } from './timeline.tsx'
import './style.css'

const everything: Filter = { outcome: 'all', destination: '', world: '', query: '' }
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches
// Aim so the subject sits in the part of the map that flight details leave clear.
// The result is in pixels, plus how much wider the view must be to fit the same subject.
function clearing(el: HTMLCanvasElement | null) {
  const w = el?.clientWidth ?? 0,
    h = el?.clientHeight ?? 0
  const info = el?.parentElement?.querySelector('.atlasInfo')
  if (!w || !h || !(info instanceof HTMLElement)) return { right: 0, up: 0, grow: 1 }
  const below = info.offsetWidth > w * 0.7
  const right = below ? 0 : (w - info.offsetLeft) / 2,
    up = below ? (info.offsetTop - h) / 2 : 0
  const open = Math.min(w - right * 2, h + up * 2)
  return { right, up, grow: Math.min(w, h) / Math.max(80, open) }
}
const planets = bodies.filter((b) => b.parent === 0)

// Open on the planet where most flights began. Short hops are invisible at system scale.
function busiest(tracks: Track[]) {
  const count = new Map<number, number>()
  for (const { samples } of tracks)
    if (samples.length) count.set(samples[0][1], (count.get(samples[0][1]) ?? 0) + 1)
  return [...count].toSorted((a, b) => b[1] - a[1])[0]?.[0] ?? 0
}
const bodySpan = (id: number) => (id ? bodies[id].R * 2.1 : bodies[5].D * 1.12)

export function Atlas({ flights, onClose }: { flights: AtlasFlight[]; onClose: () => void }) {
  const tracks = useMemo(() => prepare(flights), [flights])
  const [filter, setFilter] = useState(everything)
  const [selectedId, setSelected] = useState<string>()
  const [following, setFollowing] = useState(false)
  const [focus, setFocus] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [speed, setSpeed] = useState<number | 'auto'>('auto')
  const [skip, setSkip] = useState(true)
  const [zoomed, setZoomed] = useState(false)
  const [drawer, setDrawer] = useState(false)
  const [now, setNow] = useState(0)
  const [fitting, setFitting] = useState<Track>()

  const root = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null)
  const [camera] = useState(() => atlasCamera())
  const time = useRef(0),
    ready = useRef(false),
    dirty = useRef(true),
    hover = useRef<string>(undefined),
    hits = useRef<Hit[]>([]),
    closeness = useRef(1)

  const shown = useMemo(() => tracks.filter((track) => matches(track, filter)), [tracks, filter])
  const selected = tracks.find((track) => track.flight.id === selectedId)
  const extent = useMemo(() => {
    const from = tracks[0]?.start ?? 0
    return {
      from,
      to: Math.max(
        from + 60,
        tracks.reduce((end, track) => Math.max(end, track.end), from),
      ),
    }
  }, [tracks])
  const close = zoomed && selected && selected.end > selected.start
  const range = close ? { from: selected.start, to: selected.end } : extent

  const live = {
    shown,
    selected,
    following,
    playing,
    speed,
    skip,
    range,
    focus,
  }
  const latest = useRef(live)
  useLayoutEffect(() => {
    latest.current = live
    dirty.current = true
    // Keep keys in the atlas after the focused button goes away.
    if (document.activeElement === document.body) root.current?.focus()
  })

  function hideList() {
    if (!drawer) return
    setDrawer(false)
    root.current?.focus()
  }
  function seek(t: number) {
    time.current = t
    dirty.current = true
    setNow(t)
  }
  function visit(id: number, instant = reduced()) {
    setFollowing(false)
    setFocus(id)
    camera.go(id, { x: 0, y: 0, z: 0 }, bodySpan(id), time.current, instant)
    dirty.current = true
  }
  function frame(track: Track) {
    const id = homeFrame(track),
      { center, radius } = pathOf(track, id)
    const { right, up, grow } = clearing(canvas.current)
    const span = Math.max(radius * 1.35, 400) * grow
    const aside = camera.across((right * span) / unit(), (up * span) / unit())
    setFollowing(false)
    setFocus(id)
    const target = { x: center.x + aside.x, y: center.y + aside.y, z: center.z + aside.z }
    camera.go(id, target, span, time.current, reduced())
    dirty.current = true
  }
  function select(track?: Track) {
    setSelected(track?.flight.id)
    setZoomed(!!track)
    hideList()
    if (!track) {
      setFollowing(false)
      return
    }
    seek(clamp(time.current, track.start, track.end))
    setFitting(track)
  }
  function follow(track: Track) {
    if (following) {
      setFollowing(false)
      return
    }
    closeness.current = 1
    if (time.current >= track.end || time.current < track.start) seek(track.start)
    setFollowing(true)
    setPlaying(true)
  }
  function togglePlay() {
    if (!playing && time.current >= range.to) seek(range.from)
    setPlaying(!playing)
  }
  function zoomBy(factor: number, x = 0, y = 0) {
    if (following) closeness.current = clamp(closeness.current * factor, 0.02, 60)
    else camera.scale(factor, x, y, unit())
    dirty.current = true
  }
  function unit() {
    const el = canvas.current
    return el ? Math.max(1, Math.min(el.clientWidth, el.clientHeight) / 2) : 1
  }

  useEffect(() => {
    root.current?.focus()
  }, [])
  useLayoutEffect(() => {
    if (!tracks.length) return
    if (!ready.current) {
      // Begin at the end of the record, with every path already drawn.
      ready.current = true
      seek(extent.to)
      visit(busiest(tracks), true)
    } else if (time.current < extent.from || time.current > extent.to) {
      seek(clamp(time.current, extent.from, extent.to))
    }
  }, [tracks])

  // Measure the details panel after it opens.
  useLayoutEffect(() => {
    if (!fitting) return
    setFitting(undefined)
    if (fitting.samples.length) frame(fitting)
  }, [fitting])

  const populated = tracks.length > 0
  useEffect(() => {
    const el = canvas.current,
      g = el?.getContext('2d')
    if (!el || !g) return
    let request = 0,
      previous = performance.now(),
      reported = 0
    const observer = new ResizeObserver(() => {
      dirty.current = true
    })
    observer.observe(el)
    function tick(at: number) {
      request = requestAnimationFrame(tick)
      if (!el || !g) return
      const dt = Math.min(0.1, (at - previous) / 1000)
      previous = at
      const { shown, selected, following, playing, speed, skip, range, focus } = latest.current
      if (playing) {
        const aloft = selected && !shown.includes(selected) ? [...shown, selected] : shown
        const t = advance(aloft, time.current, dt, { speed, skip, to: range.to, lead: selected })
        time.current = t
        dirty.current = true
        const done = t >= range.to
        if (done) setPlaying(false)
        if (done || at - reported > 90) {
          reported = at
          setNow(t)
        }
      }
      if (following && selected) {
        const place = locate(selected, Math.max(time.current, selected.start))
        if (place) {
          const { body, x, y, z } = place,
            R = bodies[body].R
          const altitude = Math.max(0, Math.hypot(x, y, z) - R)
          const span = Math.max(R * 0.12, altitude * 2.2) * closeness.current
          const { right, up } = clearing(el),
            k = camera.view.span / Math.max(1, Math.min(el.clientWidth, el.clientHeight) / 2)
          const aside = camera.across(right * k, up * k)
          const target = { x: x + aside.x, y: y + aside.y, z: z + aside.z }
          camera.follow(body, target, span, time.current, dt, reduced())
          if (body !== focus) setFocus(body)
          dirty.current = true
        }
      } else if (camera.update(dt)) dirty.current = true
      if (!dirty.current) return
      const w = el.clientWidth,
        h = el.clientHeight
      if (!w || !h) return
      dirty.current = false
      const density = Math.min(devicePixelRatio || 1, 2)
      if (el.width !== Math.round(w * density) || el.height !== Math.round(h * density)) {
        el.width = Math.round(w * density)
        el.height = Math.round(h * density)
      }
      g.setTransform(density, 0, 0, density, 0, 0)
      const picture = draw(g, w, h, {
        view: camera.view,
        t: time.current,
        tracks: shown,
        selected,
        hover: hover.current,
      })
      hits.current = picture.hits
      if (picture.stale) dirty.current = true
    }
    request = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(request)
      observer.disconnect()
    }
  }, [populated])

  const gesture = useRef({ pointers: new Map<number, { x: number; y: number }>(), moved: 0 })
  function local(e: { clientX: number; clientY: number }) {
    const box = canvas.current?.getBoundingClientRect()
    return { x: e.clientX - (box?.left ?? 0), y: e.clientY - (box?.top ?? 0) }
  }
  function pick(p: { x: number; y: number }) {
    const near = hits.current
      .map((hit) => ({ hit, d: Math.hypot(hit.x - p.x, hit.y - p.y) }))
      .filter(({ hit, d }) => d <= hit.r + 4)
    // Ships sit in front of planets, even when the planet's center is closer.
    return near.toSorted(
      (a, b) => Number(a.hit.kind === 'body') - Number(b.hit.kind === 'body') || a.d - b.d,
    )[0]?.hit
  }
  function pointerDown(e: PointerEvent) {
    const { pointers } = gesture.current
    if (!pointers.size) gesture.current.moved = 0
    pointers.set(e.pointerId, local(e))
    canvas.current?.setPointerCapture(e.pointerId)
  }
  function pointerMove(e: PointerEvent) {
    const { pointers } = gesture.current,
      from = pointers.get(e.pointerId),
      to = local(e)
    if (!from) {
      const hit = pick(to),
        id = hit?.kind === 'flight' ? hit.id : undefined
      if (canvas.current) canvas.current.style.cursor = hit ? 'pointer' : ''
      if (id !== hover.current) {
        hover.current = id
        dirty.current = true
      }
      return
    }
    const dx = to.x - from.x,
      dy = to.y - from.y
    const other = [...pointers].find(([id]) => id !== e.pointerId)?.[1]
    gesture.current.moved += Math.hypot(dx, dy)
    pointers.set(e.pointerId, to)
    if (gesture.current.moved < 5) return
    if (!other && (e.shiftKey || e.buttons & 2)) camera.turn(dx * 0.007, -dy * 0.007)
    else {
      if (other) {
        const was = Math.hypot(from.x - other.x, from.y - other.y),
          is = Math.hypot(to.x - other.x, to.y - other.y)
        const el = canvas.current
        if (el && was > 1 && is > 1)
          zoomBy(
            was / is,
            (to.x + other.x) / 2 - el.clientWidth / 2,
            (to.y + other.y) / 2 - el.clientHeight / 2,
          )
      }
      if (!other || !following) {
        if (following) setFollowing(false)
        camera.pan(other ? dx / 2 : dx, other ? dy / 2 : dy, unit())
      }
    }
    dirty.current = true
  }
  function pointerUp(e: PointerEvent) {
    const { pointers, moved } = gesture.current
    if (!pointers.delete(e.pointerId) || pointers.size || moved >= 5 || e.type !== 'pointerup' || e.button)
      return
    const hit = pick(local(e))
    if (hit?.kind === 'body') visit(Number(hit.id))
    else if (hit) select(tracks.find((track) => track.flight.id === hit.id))
  }
  function wheel(e: WheelEvent) {
    e.preventDefault()
    const p = local(e),
      el = canvas.current
    if (!el) return
    const lines = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 240 : 1
    zoomBy(
      Math.exp(clamp(e.deltaY * lines, -240, 240) * (e.ctrlKey ? 0.008 : 0.0022)),
      p.x - el.clientWidth / 2,
      p.y - el.clientHeight / 2,
    )
  }
  function mapKey(e: KeyboardEvent) {
    const step = { ArrowLeft: [60, 0], ArrowRight: [-60, 0], ArrowUp: [0, 60], ArrowDown: [0, -60] }[e.key]
    if (step) {
      setFollowing(false)
      camera.pan(step[0], step[1], unit())
      dirty.current = true
    } else if (e.key === '+' || e.key === '=') zoomBy(0.75)
    else if (e.key === '-') zoomBy(1.33)
    else return
    e.preventDefault()
  }
  function keyDown(e: KeyboardEvent) {
    // The game listens on the document and would fly the ship behind the atlas.
    e.stopPropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      if (drawer) hideList()
      else if (selected) select()
      else onClose()
      return
    }
    const control = e.target instanceof Element && e.target.closest('button, select, input:not([type=range])')
    if (e.key === ' ' && !control && populated) {
      e.preventDefault()
      togglePlay()
    }
  }
  function toggleTilt() {
    const { yaw, tilt } = camera.view
    if (tilt) camera.turn(-yaw, -tilt)
    else camera.turn(0, 1.05)
    dirty.current = true
  }

  return (
    <div
      class="atlas"
      ref={root}
      role="dialog"
      aria-modal="true"
      aria-label="Flight atlas"
      tabIndex={-1}
      onKeyDown={keyDown}
      onKeyUp={(e) => e.stopPropagation()}
    >
      <div class="atlasHead">
        <Icon i={Globe} size={24} />
        <h2>Flight atlas</h2>
        {populated && (
          <div class="atlasClock">
            <small>World time</small>
            <strong>{date(now)}</strong>
            <span>{timeOfDay(now)} UTC</span>
          </div>
        )}
        <B i={X} label="Close atlas" class="atlasClose" onClick={onClose} />
      </div>
      {populated ? (
        <>
          <div class={'atlasBody' + (drawer ? ' atlasOpen' : '')}>
            <FlightList
              tracks={tracks}
              shown={shown}
              filter={filter}
              selected={selected}
              onFilter={setFilter}
              onReset={() => setFilter(everything)}
              onSelect={select}
              onHide={hideList}
            />
            <div class="atlasStage">
              <canvas
                ref={canvas}
                role="img"
                tabIndex={0}
                aria-label={`Map of ${shown.length} flights around ${bodies[focus].name}. Arrow keys pan, plus and minus zoom.`}
                onPointerDown={pointerDown}
                onPointerMove={pointerMove}
                onPointerUp={pointerUp}
                onPointerCancel={pointerUp}
                onPointerLeave={() => {
                  hover.current = undefined
                  dirty.current = true
                }}
                onContextMenu={(e) => e.preventDefault()}
                onWheel={wheel}
                onKeyDown={mapKey}
              />
              <div class="atlasTools">
                <B class="soft atlasListButton" i={List} onClick={() => setDrawer(true)}>
                  Flights <b>{shown.length}</b>
                </B>
                <select
                  aria-label="Center the map on"
                  value={focus}
                  onChange={(e) => visit(Number(e.currentTarget.value))}
                >
                  <option value={0}>Solar system</option>
                  {planets.map((planet) => (
                    <optgroup key={planet.id} label={planet.name}>
                      <option value={planet.id}>{planet.name}</option>
                      {planet.children.map((moon) => (
                        <option key={moon.id} value={moon.id}>
                          {moon.name}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </select>
                {focus !== 0 && (
                  <B class="soft" i={Orbit} label="Show the solar system" onClick={() => visit(0)} />
                )}
              </div>
              <div class="atlasZoom">
                <B i={Plus} label="Zoom in" onClick={() => zoomBy(0.6)} />
                <B i={Minus} label="Zoom out" onClick={() => zoomBy(1 / 0.6)} />
                <B
                  i={Maximize}
                  label={selected ? 'Fit this flight' : 'Reset zoom'}
                  onClick={() => (selected?.samples.length ? frame(selected) : visit(focus))}
                />
                <B i={Rotate3d} label="Tilt the map. Shift-drag to rotate." onClick={toggleTilt} />
              </div>
              {selected && (
                <Inspector
                  track={selected}
                  now={now}
                  following={following}
                  onFit={() => frame(selected)}
                  onFollow={() => follow(selected)}
                  onClose={() => select()}
                />
              )}
              {!shown.length && (
                <div class="atlasNone" role="status">
                  <p>No flights match these filters.</p>
                  <button type="button" class="soft" onClick={() => setFilter(everything)}>
                    Clear filters
                  </button>
                </div>
              )}
            </div>
          </div>
          <Timeline
            tracks={shown}
            selected={selected}
            range={range}
            zoomed={!!close}
            now={now}
            playing={playing}
            speed={speed}
            skip={skip}
            onSeek={seek}
            onPlay={togglePlay}
            onSpeed={setSpeed}
            onSkip={setSkip}
            onZoom={(value) => {
              if (value && selected) seek(clamp(time.current, selected.start, selected.end))
              setZoomed(value)
            }}
          />
        </>
      ) : (
        <div class="atlasEmpty">
          <Icon i={Globe} size={56} />
          <h2>No flights recorded yet</h2>
          <p>Launch a ship and its path will appear here, alongside flights shared by other worlds.</p>
          <button type="button" class="primary" onClick={onClose}>
            Back to the game
          </button>
        </div>
      )}
    </div>
  )
}
