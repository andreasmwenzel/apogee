import { geometry, spine, drop, place, partOf, radial } from './assembly.js'

// Freeze the original screen coordinates for a drag. The live preview may
// reframe the entire vehicle without moving the target under the cursor.
export function sockets(s, part, view, source) {
  const { x, y, unit } = s.bay
  const { rows, height } = geometry(s.config)
  const project = (a, b, d = 0) =>
    view?.project(a, b, d) ?? {
      x: x + unit * (a * Math.cos(s.camera.azimuth) - d * Math.sin(s.camera.azimuth)),
      y: y + (height / 2 - b) * unit,
    }
  const targets = []
  const add = (position, point, label, r = 52) => targets.push({ ...position, point, label, r })
  const { slot } = part
  const axial = ['pod', 'upper', 'tank', 'engine'].includes(slot)
  if (!rows.length && axial) add({ x, y }, { insert: 0 }, 'Start stack', Infinity)
  const bottom = rows.at(-1)
  if (axial && rows.length) {
    for (const { n, top, i } of rows) {
      if ((slot === 'pod' && i !== 0) || n.slot === 'pod') continue
      if (slot === 'engine' && (rows[i - 1]?.n.slot !== 'tank' || n.slot === 'engine')) continue
      if (slot === 'upper' && rows[i - 1]?.n.slot === 'tank') continue
      add(project(0, top), { insert: i }, i ? 'Insert' : 'Attach above')
    }
    if (
      slot !== 'pod' &&
      (slot !== 'engine' || bottom.n.slot === 'tank') &&
      (slot !== 'upper' || bottom.n.slot !== 'tank')
    )
      add(project(0, bottom.base), { insert: rows.length }, 'Attach below', 74)
    if (!source)
      for (const { n, top, base, i } of rows) {
        if (n.slot === slot)
          add(
            project(0, (top + base) / 2),
            { replace: i },
            'Replace ' + partOf(n).name,
            slot === 'tank' ? 32 : 44,
          )
      }
  }
  const hasSides = rows.some((r) => r.n.sides.some(radial))
  for (const { n, i, p, base } of rows) {
    if (n.slot !== 'tank') continue
    const mid = base + 1.23 + p.length / 2
    const lowest = !rows.slice(i + 1, -1).some((r) => ['engine', 'upper'].includes(r.n.slot))
    const angle = s.camera.azimuth + Math.PI / 2
    if (slot === 'tank' && lowest && (!hasSides || source?.j != null) && !source?.part?.sides?.length) {
      for (const dir of [-1, 1])
        add(
          project(dir * 1.86 * Math.sin(angle), mid, dir * 1.86 * Math.cos(angle)),
          { host: i, at: 0.5, angle },
          'Side tanks',
          45,
        )
    }
    if (slot === 'engine')
      for (const [j, m] of n.sides.entries()) {
        if (m.slot !== 'tank') continue
        for (let k = 0; k < m.copies; k++) {
          const a = m.angle + (2 * Math.PI * k) / m.copies
          add(
            project(
              1.86 * Math.sin(a),
              Math.max(0.06, base - 1.2 + (m.at - 0.5) * p.length) + 0.35,
              1.86 * Math.cos(a),
            ),
            { host: i, branch: j },
            'Side engines',
          )
        }
      }
    if (['boost', 'fins', 'utility'].includes(slot) && (slot !== 'boost' || lowest)) {
      const at = slot === 'fins' ? 0.06 : 0.5
      for (const dir of [-1, 1])
        add(
          project(dir * 1.23 * Math.sin(angle), base + 1.23 + p.length * at, dir * 1.23 * Math.cos(angle)),
          { host: i, at, angle: s.camera.azimuth + (dir * Math.PI) / 2 },
          slot === 'utility' ? 'Surface' : 'Radial mount',
          42,
        )
    }
  }
  return targets
}
export function assembleAt(c, p, point, mode, source) {
  if (!point) return
  let moving
  if (source) {
    const { i, j, engine } = source
    moving = engine ? null : j == null ? spine(c)[i] : spine(c)[i].sides[j]
    c = drop(c, i, j, engine)
    point = { ...point }
    if (j == null) {
      if (point.insert > i) point.insert--
      if (point.host === i) return
      if (point.host > i) point.host--
    }
    if (moving?.slot === 'tank' && point.insert != null && !moving.sides) {
      // Promote a mirrored side tank to the centreline, preserving its engine.
      const next = place(c, p, point, mode)
      if (next && moving.engine != null)
        return place(next, { slot: 'engine', index: moving.engine }, { insert: point.insert + 1 })
      return next
    }
  }
  return place(c, p, point, moving?.copies ?? mode, moving)
}
export function pickPart(s, p, view) {
  if (view) return view.pick(p.x, p.y)
  if (!s.bay) return
  const { x, y, unit } = s.bay
  const { height, rows } = geometry(s.config)
  const local = height / 2 - (p.y - y) / unit
  const row = rows.find((r) => local <= r.top && local >= r.base)
  if (!row || Math.abs(p.x - x) > unit * 1.15) return
  return {
    node: row.i,
    slot: row.n.slot,
    angle: s.camera.azimuth + Math.asin(Math.max(-1, Math.min(1, (p.x - x) / unit))),
    at: Math.min(0.93, Math.max(0.07, (local - row.base - 1.23) / row.p.length)),
  }
}
