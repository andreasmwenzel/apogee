import type { Flight } from '../../flight/sim.ts'
import { pipeFlow } from '../../flight/pipe-flow.ts'
import { fuelPump } from '../../vehicle/catalog.ts'
import type { Installed } from '../../vehicle/inspection.ts'
import type { Design } from '../../vehicle/parts.ts'

export function label(item: Installed) {
  if (item.tankNumber) return item.part.name + ' · T' + item.tankNumber
  return item.part.name + (item.copies > 1 ? ' · ' + (item.copy + 1) + '/' + item.copies : '')
}
// Removal follows the assembly list. The fuel toggle only scopes fill changes.
export function removal(item: Installed, items: Installed[]) {
  const { i, j, part, copies } = item
  const joint = part.slot === 'separator'
  const motor = j >= 0 && part.slot === 'engine'
  const action = (joint ? 'unfit-' : 'discard-') + i + (j < 0 ? '' : '-' + j) + (motor ? '-engine' : '')
  const mounted =
    !joint &&
    !motor &&
    items.some((t) => t.i === i && (j < 0 ? t !== item : t.j === j && t.part.slot !== part.slot))
  const label = copies > 1 ? 'Remove all ' + copies + ' copies' : 'Remove part'
  return { action, label: label + (mounted ? ' + mounts' : '') }
}

export const kg = (n: number) => Math.round(n).toLocaleString('en-US') + ' kg'

export function readings(item: Installed, items: Installed[], config: Design, f?: Flight) {
  const p = item.part
  const stage = f?.stages[f.stages.length - item.rank]
  const flow = f && (item.port != null || 'force' in p) ? pipeFlow(f.stages, f.throttle) : undefined
  const tank = item.port != null ? flow?.ports.get(item.port)?.tank : undefined
  const pair = p.slot === 'boost' || p.slot === 'fins' ? 2 : 1
  const full = 'fuel' in p ? p.fuel / pair : 0
  const fuel = tank?.fuel ?? full * (stage?.full ? stage.fuel / stage.full : (item.fill ?? 100) / 100)
  const specs: [string, string, string][] = []
  const routes: [string, string, string][] = []
  let pumps = 0
  if (item.port != null)
    for (const { from, to } of config.pipes ?? []) {
      const out = from === item.port
      if (!out && to !== item.port) continue
      const other = items.find((t) => t.port === (out ? to : from))
      if (!out && !other) continue
      if (out) pumps++
      const link = flow?.links.find((l) => l.source.tank.id === from && l.target.tank.id === to)
      const status = !other
        ? 'Disconnected'
        : !f
          ? fuelPump.rate + ' kg/s max'
          : link?.rate
            ? +link.rate.toFixed(1) + ' kg/s'
            : !link?.source.tank.fuel
              ? 'Source dry'
              : link.target.tank.fuel >= link.target.tank.full
                ? 'Target full'
                : 'Blocked'
      routes.push([
        (out ? '→ ' : '← ') + (other ? label(other) : 'Outlet'),
        status,
        out ? 'Pumping to destination' : 'Receiving from source',
      ])
    }
  if (pumps)
    specs.push([
      'Pumps',
      kg(pumps * fuelPump.dry),
      'Carried by this source tank, even if the destination is lost',
    ])
  specs.push(['Dry mass', kg(p.dry / pair), 'Part alone, without propellant or pumps'])
  if ('force' in p && p.slot !== 'utility') {
    if (f) {
      const burn = stage && flow?.burns.get(stage)
      const source = item.j >= 0 ? items.find((t) => t.key + '-engine' === item.key)?.port : undefined
      const port = source != null ? flow?.ports.get(source) : undefined
      const firing = port ? port.burn : burn
      specs.unshift([
        'Engine',
        firing ? 'Firing' : stage?.waiting ? 'Waiting' : 'Off',
        'Current ignition and fuel supply',
      ])
    }
    specs.push(
      ['Rated thrust', +(p.force / pair / 1000).toFixed(1) + ' kN', 'Maximum vacuum thrust'],
      ['Isp', Math.round(p.seaIsp) + ' / ' + p.isp + ' s', 'Specific impulse at sea level and in vacuum'],
    )
  }
  if (p.slot === 'chute') {
    const pack = f?.chutes.find((c) => c.index === p.index)
    if (pack)
      specs.push([
        'Canopy',
        pack.torn ? 'Torn' : pack.deployed ? Math.round(pack.open * 100) + '% open' : 'Packed',
        'Deployment state',
      ])
    specs.push(
      ['Canopy area', p.area + ' m²', 'Fully open area'],
      ['Pressure limit', p.maxQ / 1000 + ' kPa', 'Maximum dynamic pressure for deployment'],
    )
  }
  if (p.slot === 'utility') {
    if (p.shape === 'rcs')
      specs.push([
        'RCS fuel',
        kg(f ? (stage?.rcs?.find((j) => j.id === item.key)?.fuel ?? 0) : p.capacity),
        'Dedicated maneuvering propellant',
      ])
    if (p.generation) specs.push(['Generation', p.generation + ' EC/s', 'Reference output at Terra'])
    if (p.cooling) specs.push(['Cooling', 'Passive', 'Adds radiator cooling to the host stage'])
    specs.push(['Drag area', p.area + ' m²', 'Additional area when the host core is active'])
  }
  if ('battery' in p && p.battery)
    specs.push(['Battery', p.battery + ' EC', 'Capacity on the shared electrical bus'])
  if ('torque' in p && p.torque)
    specs.push(['Torque', p.torque / 1000 + ' kN·m', 'Maximum attitude control torque'])
  if (p.slot === 'fins') {
    const fin = f?.finState?.[item.key]
    if (fin)
      specs.push(
        ['Temperature', Math.round(fin.temperature) + ' K', 'Fin temperature'],
        ['Damage', Math.round(fin.damage * 100) + '%', 'Accumulated structural damage'],
      )
  }
  specs.push(['Impact', p.impact + ' m/s', 'Ground contact speed limit'])
  return { fuel, full, specs, routes }
}
