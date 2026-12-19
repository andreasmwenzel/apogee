import { sunlight, localVector } from '../world/ephemeris.ts'
import { centerHeight } from './ground-clearance.ts'
import { legRadius } from '../flight/landing.ts'
import { bells as bellStyles, bellWidth, tanks, type EngineModel, type TankModel } from './families.ts'
import { setProjection } from './part-inspection.ts'
import { surfaceMotion } from '../flight/rotation.ts'
import type { ModelDesign } from './rocket.ts'
import type { MountPreview } from '../vehicle/attachment.ts'
import type { DragSource } from '../vehicle/loose.ts'
import type { Bay } from './loose-parts.ts'
import { canopyColor, canopies } from './canopies.ts'
import { engines } from '../flight/propulsion.ts'
import { pipePaths } from './pipe-path.ts'
import { geometry, radial, parallel, mountFrame, radialBody, mountId } from '../vehicle/assembly.ts'
import { vehicleModels, metal, safety } from './palette.ts'
import { parts } from '../vehicle/parts.ts'
import { bellCenters } from './engine.ts'
import { measure, type Flight } from '../flight/sim.ts'

interface Profile {
  config: ModelDesign
  f?: Flight | null
  view?: string
  camera?: { azimuth: number } | null
  bay?: Bay
  mountPreview?: MountPreview
  dragSource?: DragSource | null
}

// Canvas profile for browsers that cannot create a WebGL 2 context.
export function drawCanvasVehicle(
  g: CanvasRenderingContext2D,
  s: Profile,
  x: number,
  y: number,
  height: number,
) {
  const { f } = s
  const preview = s.mountPreview
  const config: ModelDesign = s.f?.hull ?? preview?.draft ?? s.config
  const lifted = preview ? null : s.dragSource
  const paint = vehicleModels(config).paint.primary
  const count = f?.capsule ? 0 : (f?.stages.length ?? Infinity)
  const { height: length, rows, sideRank } = geometry(config, count)
  const scale = height / length
  g.save()
  g.translate(x, y + height / 2 - centerHeight(f, length) * scale)
  g.rotate(f?.pitch || 0)
  g.scale(scale, scale)
  g.translate(0, -length / 2)
  if (s.view === 'build' || s.view === 'pad') {
    const matrix = g.getTransform()
    const ratio = Math.min(window.devicePixelRatio || 1, 2)
    const angle = s.camera?.azimuth ?? 0
    setProjection((px, py, pz) => {
      const point = matrix.transformPoint({ x: px * Math.cos(angle) - pz * Math.sin(angle), y: length - py })
      return { x: point.x / ratio, y: point.y / ratio }
    })
  }
  // Project the solar direction onto the transverse axis of this profile.
  const sun = f?.orbit ? sunlight(f.bodies, f.b, f.t, f) : undefined
  const ray = sun && f ? localVector(sun, measure(f)) : undefined
  const side = ray && f ? ray.x * Math.cos(f.pitch) - ray.y * Math.sin(f.pitch) : 1
  function shell(cx: number, top: number, bottom: number, r: number, tip = r, color = '#eef2fa') {
    g.beginPath()
    g.moveTo(cx - tip, top)
    g.lineTo(cx + tip, top)
    g.lineTo(cx + r, bottom)
    g.lineTo(cx - r, bottom)
    g.closePath()
    g.fillStyle = color
    g.fill()
    const span = side < 0 ? -r : r
    const shade = g.createLinearGradient(cx - span, 0, cx + span, 0)
    shade.addColorStop(0, '#112447bb')
    shade.addColorStop(0.3, '#33518655')
    const shine = sun ? Math.abs(side) * sun.visibility : 1
    shade.addColorStop(0.72, 'rgba(255,250,217,' + 0.133 * shine + ')')
    shade.addColorStop(0.95, 'rgba(255,204,140,' + 0.333 * shine + ')')
    shade.addColorStop(1, '#3f293768')
    g.fillStyle = shade
    g.fill()
    if (sun && sun.visibility < 1) {
      g.fillStyle = 'rgba(5,12,27,' + 0.72 * (1 - sun.visibility) + ')'
      g.fill()
    }
  }
  function engine(
    cx: number,
    r: number,
    height: number,
    model: EngineModel,
    bells = 1,
    scale = 1,
    side = false,
    spread = scale,
  ) {
    const firing = f?.thrust && (!parallel(f.stages[0]) || engines(f.stages).includes(f.stages[side ? 0 : 1]))
    const vacuum = f && (!f.b.H || measure(f).alt > f.b.H * 0.45)
    const azimuth = s.camera?.azimuth ?? 0
    const positions = bellCenters(bells, spread)
      .map(({ x, z }) => ({
        x: cx + x * Math.cos(azimuth) - z * Math.sin(azimuth),
        depth: z * Math.cos(azimuth) + x * Math.sin(azimuth),
      }))
      .sort((a, b) => a.depth - b.depth)
    r *= scale
    for (const { x } of positions) {
      const y = length
      shell(x, y - height, y - 0.7 * height, 0.38 * r, 0.5 * r, '#ad724c')
      const { bands, jacket } = bellStyles[model]
      const width = (t: number) => r * (bellWidth(model, t) + 0.043)
      for (let i = 9; i >= 0; i--) {
        const t = i / 10,
          base = y - 0.7 * height * t
        shell(x, base - 0.07 * height, base + 0.002, width(t), width(t + 0.1), jacket)
        if (bands.includes(i))
          shell(x, base - 0.018 * height, base + 0.017 * height, width(t) + 0.02, width(t), metal.silver)
      }
      g.beginPath()
      g.ellipse(x, y, r, r * 0.12, 0, 0, Math.PI * 2)
      g.fillStyle = firing ? '#ffad63' : '#15131a'
      g.fill()
      g.lineWidth = 0.04 * r
      g.strokeStyle = '#c6ccd4'
      g.stroke()
      if (!firing) continue
      const end = y + r * (vacuum ? 17 : 13) * Math.sqrt(f.throttle)
      const flame = g.createLinearGradient(0, y, 0, end)
      flame.addColorStop(0, '#fffff2')
      flame.addColorStop(0.22, vacuum ? '#95dfff' : '#ffce7a')
      flame.addColorStop(1, vacuum ? '#407aff00' : '#ff481900')
      g.fillStyle = flame
      g.beginPath()
      g.moveTo(x - r * 0.88, y)
      g.lineTo(x + r * 0.88, y)
      const spread = vacuum ? r * 1.9 : 0
      g.lineTo(x + spread, end)
      g.lineTo(x - spread, end)
      g.fill()
      glow(g, x, y, r * 1.7, vacuum ? '#a4ddffcc' : '#ffb73dcc')
    }
  }
  // Record side parts in draw order for picking on Canvas.
  const sides: Bay['sides'] = s.view === 'build' ? [] : undefined
  if (s.bay && sides) s.bay.sides = sides
  const ink = '#14213a'
  function tankShell(model: TankModel, cx: number, top: number, h: number, r: number) {
    const { hoops, ribs, shell: color } = tanks[model]
    shell(cx, top, top + h, r, r, model === 'panelled' ? '#e0e6eb' : color)
    if (ribs) {
      for (let i = 1; i < ribs / 2; i++) {
        const offset = r * Math.cos((i * 2 * Math.PI) / ribs)
        shell(cx + offset, top, top + h, 0.024, 0.024, metal.structuralSteel)
        if (model === 'panelled')
          shell(
            cx + offset,
            top + h * 0.21 - 0.14,
            top + h * 0.21 + 0.14,
            0.044,
            0.044,
            i % 3 ? metal.silver : paint,
          )
      }
    }
    if (model === 'insulated') {
      const rows = Math.ceil(h / 0.85)
      for (let i = 1; i < rows; i++)
        shell(cx, top + (h * i) / rows, top + (h * i) / rows + 0.019, r, r, '#8c482e')
    }
    for (const t of hoops) {
      const y = top + h * t
      shell(cx, y - 0.05, y + 0.05, r + 0.028, r + 0.028, model === 'insulated' ? '#eef2fa' : ink)
      if (model === 'banded' || model === 'panelled')
        shell(cx, y - 0.017, y + 0.017, r + 0.034, r + 0.034, paint)
    }
  }
  for (const { n, p, base, top, i } of rows) {
    if (lifted?.i != null && lifted.j == null && i >= lifted.i) continue
    const a = length - top,
      b = length - base
    const r = p.diameter / 2
    if (p.slot === 'engine') {
      if (base > 0) {
        const lower = rows[i + 1].rise ? r : rows[i + 1].p.diameter / 2
        shell(0, a, b, lower, r, ink)
        shell(0, b - p.height * 0.07, b, lower, lower + (r - lower) * 0.07, paint)
      } else {
        const height = p.height * 0.8
        shell(0, a, b - height, r * 0.89, r, ink)
        shell(0, a + p.height * 0.06, a + p.height * 0.1, r, r, paint)
        engine(0, p.r, height, p.model, p.bells, 1, false, r * 0.94)
      }
    }
    if (p.slot !== 'tank') continue
    if (!config.sideOnly) {
      const cap = (b - a) * 0.09
      shell(0, a, b, r, r, p.model === 'insulated' ? '#eef2fa' : ink)
      shell(0, a + cap * 0.6, a + cap * 0.9, r, r, paint)
      shell(0, b - cap * 0.9, b - cap * 0.6, r, r, paint)
      tankShell(p.model, 0, a + cap, b - a - 2 * cap, r)
      if (p.model === 'banded') {
        // Short tanks carry the same round insignia as the WebGL skin.
        const center = a + 0.62 + p.length / 2
        g.fillStyle = paint
        g.beginPath()
        g.arc(0, center, 0.34, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = '#fff'
        g.beginPath()
        g.moveTo(0, center - 0.27)
        g.lineTo(0.2, center + 0.2)
        g.lineTo(0, center + 0.08)
        g.lineTo(-0.2, center + 0.2)
        g.fill()
      } else if (p.model === 'classic') {
        g.fillStyle = ink
        g.font = 'bold .38px sans-serif'
        g.textAlign = 'center'
        Array.from('APOGEE').forEach((letter, i) => g.fillText(letter, 0, a + 0.98 + i * 0.45))
      }
    }
    for (const [j, m] of n.sides.entries()) {
      if (m.slot === 'chute') continue
      const moving = lifted?.i === i && lifted.j === j
      if (moving && !lifted.engine) continue
      if (m.onRadial && lifted?.i === i && lifted.children?.length) continue
      if ((radial(m) || m.onRadial) && count < sideRank) continue
      const body = radial(m) ? radialBody(p, base, m) : undefined
      function region(
        cx: number,
        top: number,
        bottom: number,
        radius: number,
        branchEngine = false,
        axis?: number,
      ) {
        if (preview?.mount !== m)
          sides?.push({
            node: i,
            sideIndex: j,
            slot: m.slot,
            branchEngine,
            cylinder:
              body && axis != null
                ? {
                    axis,
                    radius: body.radius * scale,
                    start: y + (length / 2 - body.start) * scale,
                    length: body.length * scale,
                  }
                : undefined,
            x: x + cx * scale,
            y: y + ((top + bottom - length) * scale) / 2,
            width: Math.max(14, 2 * radius * scale),
            height: Math.max(14, (bottom - top) * scale),
          })
      }
      for (let k = 0; k < m.copies; k++) {
        const frame = mountFrame(n, base, m, k)
        const az = s.camera?.azimuth ?? 0
        const offset = frame.x * Math.cos(az) - frame.z * Math.sin(az)
        const angle = frame.angle - az
        const pos = length - frame.y
        if (frame.axis != null && Math.cos(frame.axis - az) < -0.65) continue
        if (m.slot === 'utility') {
          if (Math.cos(angle) > -0.15) {
            const cx = offset + Math.sin(angle) * (frame.radius + 0.11)
            const equipment = parts.utility[m.index]
            if (equipment.shape === 'rcs') {
              const extent = equipment.id === 'utility-puff-rcs' ? 0.313 : 0.386
              shell(cx, pos - extent, pos + extent, 0.085, 0.085, ink)
              shell(cx, pos - 0.082, pos + 0.082, extent, extent, ink)
              shell(cx, pos - 0.166, pos + 0.166, 0.169, 0.169)
              shell(cx, pos - 0.116, pos + 0.116, 0.119, 0.119, paint)
              shell(cx, pos - 0.074, pos + 0.074, 0.077, 0.077, ink)
              const jet = f?.jets?.[m.ids?.[k] ?? mountId(i, j, k)]
              if (jet) {
                g.save()
                g.translate(cx, pos)
                g.strokeStyle = '#a2edff'
                g.lineWidth = 0.14
                for (const [dx, dy] of [
                  [-jet[0] * Math.cos(angle), 0],
                  [0, jet[1]],
                  [-jet[2] * Math.sin(angle), 0],
                ]) {
                  g.beginPath()
                  g.moveTo(0, 0)
                  g.lineTo(dx * 1.6, dy * 1.6)
                  g.stroke()
                }
                g.restore()
              }
              region(cx, pos - extent, pos + extent, extent)
              continue
            }
            if (equipment.shape === 'wheel') {
              const radius = equipment.radius
              for (const [scale, color] of [
                [1, ink],
                [0.92, metal.copper],
                [0.74, ink],
                [0.33, '#bcc8d8'],
              ] as const) {
                g.beginPath()
                g.ellipse(
                  cx,
                  pos,
                  radius * scale * Math.max(0.42, Math.cos(angle)),
                  radius * scale,
                  0,
                  0,
                  Math.PI * 2,
                )
                g.fillStyle = color
                g.fill()
              }
              region(cx, pos - radius, pos + radius, radius)
              continue
            }
            shell(cx, pos - 0.25, pos + 0.25, 0.19, 0.18, '#7499bc')
            region(cx, pos - 0.25, pos + 0.25, 0.19)
          }
        } else if (m.slot === 'fins') {
          const r = parts.fins[m.index].width
          const cx = offset + Math.sin(angle) * (frame.radius + r / 2)
          shell(cx, pos - parts.fins[m.index].height + 0.95, pos + 0.95, r / 2, 0.04, paint)
          region(cx, pos - parts.fins[m.index].height + 0.95, pos + 0.95, r / 2)
        } else if (Math.cos(angle) > -0.65) {
          const cx = Math.sin(angle) * (body?.distance ?? 1.85)
          if (m.slot === 'separator' || (m.separator != null && m.separator >= 0)) {
            const offset = Math.sin(angle) * (frame.radius + 0.06)
            shell(offset, pos - 0.58, pos + 0.58, 0.18, 0.18, ink)
            for (const k of [-0.35, 0, 0.35])
              shell(offset, pos + k - 0.08, pos + k + 0.08, 0.2, 0.2, safety.stripe)
            if (m.slot === 'separator') {
              region(offset, pos - 0.58, pos + 0.58, 0.2)
              continue
            }
          }
          if (!body) continue
          const end = length - body.bottom
          const start = length - body.start - body.length
          const r = body.radius
          region(cx, start - 1.65, end - 0.78, r, false, angle)
          const strap = m.slot === 'boost' && parts.boost[m.index].height
          shell(cx, start - 1.65, start, r, 0.04, strap ? '#eef2fa' : paint)
          shell(cx, start, end - 0.78, r)
          if (m.slot === 'tank') tankShell(parts.tank[m.index].model, cx, start, body.length, r)
          if (strap)
            for (const t of [0.16, 0.43, 0.7, 0.778]) {
              const y = end - t * strap
              shell(cx, y - 0.06, y + 0.06, r, r, ink)
              if (t === 0.16 || t === 0.7) shell(cx, y - 0.17, y - 0.06, r, r, paint)
            }
          shell(cx, end - 1.65, end - 0.78, r, r, ink)
          if (!moving && (m.slot === 'boost' || m.engine != null)) {
            g.save()
            g.translate(0, end - length)
            region(cx, end - 0.9, end, r * 0.8, m.slot === 'tank')
            const motor = m.engine == null ? undefined : parts.engine[m.engine]
            engine(
              cx,
              motor?.r ?? parts.boost[m.index].r * 0.8,
              0.8,
              motor?.model ?? 'sustainer',
              motor?.bells,
              motor ? Math.min(1, (2 * r) / motor.diameter) : 1,
              true,
              r * 0.94,
            )
            g.restore()
          }
        }
      }
    }
  }
  const pod = rows.find((r) => r.n.slot === 'pod')?.size
  if (pod && !config.sideOnly && !(lifted?.i === 0 && lifted.j == null)) {
    if (rows[0].p.id === 'pod-pioneer') {
      shell(0, 0.85, 1.24, 0.53, 0.46, metal.steel)
      shell(0, 0.94, 1.01, 0.52, 0.52, paint)
      shell(0, 1.23, 1.53, 0.575, 0.56)
      shell(0, 1.52, pod - 0.69, 1.06, 0.57, ink)
      for (const side of [-1, 1]) {
        shell(side * 0.33, 1.91, 2.59, 0.25, 0.197, metal.silver)
        shell(side * 0.33, 1.98, 2.51, 0.19, 0.149, '#1d5270')
      }
      shell(0, pod - 1.01, pod - 0.9, 1.06, 1.06, paint)
      shell(0, pod - 0.69, pod, 1.05, 1.05, metal.steel)
      shell(0, pod - 0.12, pod - 0.04, 1.06, 1.06, paint)
    } else {
      const p = rows[0].p
      const r = p.diameter / 2
      const start = rows[0].n.sides.some(
        (m) => m.slot === 'chute' && !parts.chute[m.index].radial && !parts.chute[m.index].drogue,
      )
        ? 0.59
        : 0
      if (p.id === 'pod-pico') {
        shell(0, start, pod, r, r)
        shell(0, start + 0.07, start + 0.13, r, r, '#edbc5a')
        for (const sign of [-1, 1]) shell(sign * 0.91, start + 0.09, pod - 0.06, 0.51, 0.51, '#2357a6')
      } else if (p.slot === 'pod' && p.probe) {
        const shoulder = start + (pod - start) * 0.42
        shell(0, start, shoulder, r, 0.05)
        shell(0, shoulder, pod, r, r)
        shell(0, start, start + 0.15, r * 0.28, 0.04, paint)
      } else {
        shell(0, start, pod, r, 0.375, r === 1 ? '#eef2fa' : ink)
        for (const j of [-1, 0, 1]) shell(j * 0.39, start + 0.88, start + 1.29, 0.15, 0.12, '#41718a')
        shell(0, pod - 0.33, pod - 0.2, r, r, paint)
        shell(0, pod - 0.2, pod, r, r, ink)
      }
    }
  }
  for (const row of rows) {
    if (lifted?.i != null && row.i >= lifted.i && lifted.j == null) continue
    const above = rows[row.i - 1]?.n
    if (row.rise) {
      let level = length - row.top
      for (const step of row.reducers) {
        shell(0, level - step.height, level, step.from / 2, step.to / 2)
        shell(0, level - step.height, level - step.height * 0.9, step.to / 2 + 0.03, step.to / 2, paint)
        shell(0, level - step.height * 0.1, level, step.from / 2, step.from / 2, ink)
        level -= step.height
      }
    } else if (above?.separator != null && above.separator >= 0) {
      g.save()
      g.scale((row.p.diameter / 2 + 0.08) / 1.12, 1)
      const a = length - row.top - (above.separator === 0 ? 0.04 : 0)
      shell(0, a, a + 0.32, 1.1, 1.1, ink)
      if (above.separator === 0) {
        shell(0, a, a + 0.08, 1.12, 1.12)
        shell(0, a + 0.24, a + 0.32, 1.12, 1.12)
        for (let j = -3; j <= 3; j++) shell(j * 0.324, a + 0.093, a + 0.23, 0.092, 0.092, paint)
      } else shell(0, a + 0.08, a + 0.24, 1.12, 1.12, above.separator === 2 ? '#73e3c8' : safety.stripe)
      g.restore()
    }
  }
  if (pod)
    for (const [j, m] of rows[0].n.sides.entries()) {
      if (lifted?.i === 0 && (lifted.j == null || lifted.j === j)) continue
      if (m.slot !== 'chute') continue
      const radial = parts.chute[m.index].radial && !config.sideOnly
      const drogue = parts.chute[m.index].drogue && !config.sideOnly
      for (let k = 0; k < (radial ? m.copies : 1); k++) {
        const angle = Math.PI / 2 + (2 * Math.PI * k) / m.copies - (s.camera?.azimuth ?? 0)
        if (radial && Math.cos(angle) < -0.65) continue
        const cx = radial ? (rows[0].p.diameter / 2 + 0.04) * Math.sin(angle) : 0
        const compact = !radial && !drogue && rows[0].p.id !== 'pod-pioneer'
        const cy = compact ? 0.295 : radial ? pod - 0.95 : drogue ? 1.04 : 0.42
        const r = compact ? 0.375 : radial ? 0.26 : drogue ? 0.8 : 0.55
        const h = compact ? 0.295 : drogue ? 0.17 : 0.42
        shell(cx, cy - h, cy + h, r, r * 0.86, ink)
        shell(cx, cy - h * 0.78, cy + h * 0.78, r, r * 0.9, canopyColor(m.index, paint))
        shell(cx, cy - h * 0.14, cy + h * 0.14, r, r)
        if (preview?.mount !== m)
          sides?.push({
            node: 0,
            sideIndex: j,
            slot: 'chute',
            x: x + cx * scale,
            y: y + (cy - length / 2) * scale,
            width: Math.max(14, scale * r * 2),
            height: Math.max(14, scale * h * 2),
          })
      }
    }
  for (const { path } of pipePaths(config, count)) {
    const angle = s.camera?.azimuth ?? 0
    const [a, b] = path.map((p) => ({ x: p.x * Math.cos(angle) - p.z * Math.sin(angle), y: length - p.y }))
    g.save()
    g.translate(a.x, a.y)
    g.rotate(Math.atan2(b.y - a.y, b.x - a.x))
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    g.fillStyle = '#647789'
    g.fillRect(0, -0.07, d, 0.14)
    g.fillStyle = ink
    g.fillRect(-0.18, -0.18, 0.36, 0.36)
    g.fillStyle = '#66e9cb'
    g.beginPath()
    g.moveTo(d * 0.65 + 0.18, 0)
    g.lineTo(d * 0.65 - 0.18, -0.16)
    g.lineTo(d * 0.65 - 0.18, 0.16)
    g.fill()
    g.restore()
  }
  if (f?.gear) {
    for (const side of [-1, 1]) {
      g.strokeStyle = '#bcccdc'
      g.lineWidth = 0.13
      g.beginPath()
      g.moveTo(side, length - 2.25)
      g.lineTo(side * legRadius, length)
      g.lineTo(side, length - 1)
      g.stroke()
      shell(side * legRadius, length - 0.12, length, 0.31, 0.24, ink)
    }
  }
  if (f)
    for (const panel of canopies(f)) {
      g.save()
      const flow = surfaceMotion(f, measure(f))
      g.rotate(Math.atan2(-flow.vt, -flow.vr) - f.pitch - panel.angle)
      const radius = 5 * panel.scale,
        top = -9 * panel.length
      g.lineWidth = 0.035
      g.strokeStyle = '#fff5e4'
      for (let i = -4; i <= 4; i++) {
        const left = (i * radius) / 4
        g.beginPath()
        g.moveTo(0, 0)
        g.lineTo(left, top)
        g.stroke()
        if (i === 4) continue
        const right = ((i + 1) * radius) / 4
        const edge = (x: number) => top - 0.6 * Math.sqrt(Math.max(0, radius * radius - x * x))
        g.beginPath()
        g.moveTo(left, edge(left))
        g.lineTo(right, edge(right))
        g.lineTo(right, top)
        g.quadraticCurveTo((left + right) / 2, top - 0.4, left, top)
        g.fillStyle = i % 2 ? canopyColor(panel.index, paint) : '#fff4dc'
        g.fill()
      }
      g.restore()
    }
  g.restore()
}
export function glow(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  const a = g.createRadialGradient(x, y, 0, x, y, r)
  a.addColorStop(0, color)
  a.addColorStop(1, color.slice(0, 7) + '00')
  g.fillStyle = a
  g.fillRect(x - r, y - r, 2 * r, 2 * r)
}
