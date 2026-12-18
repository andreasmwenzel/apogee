import type { RenderState } from './scene.ts'
import { crewOffset } from './crew-offset.ts'
import { localScale } from '../world/ground.ts'
import { distance } from '../cooperative/model.ts'
import type { Flight } from '../flight/sim.ts'

// A tracking shot borrows a peer's visual pose. Flight commands and instruments
// still use the pilot's own session.
export function cameraSubject(s: RenderState): RenderState {
  const own = s.f,
    shared = s.shared
  if (!own || !shared?.camera || shared.camera === 'group' || s.view !== 'pad') return s
  const peer = s.companions?.find((p) => p.id === shared.camera && !p.pad && p.b === own.b)
  if (!peer) return s
  const f = peer.at()
  return {
    ...s,
    bodies: s.bodies,
    f,
    config: f.config,
    shared: { ...shared, vessel: peer.vessel, pad: Number(peer.id.slice(5)) },
    companions: [
      ...(s.companions ?? []).filter((p) => p !== peer),
      {
        id: 'crew-' + shared.pad,
        mode: 'shared',
        b: own.b,
        at: () => own,
        signature: 'owner',
        vessel: shared.vessel,
      },
    ],
  }
}

// The closest point of the line between the two craft must clear the planet.
export function visiblePeer(a: Flight, b: Flight) {
  if (a.b !== b.b) return false
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z
  const k = Math.max(0, Math.min(1, -(a.x * dx + a.y * dy + a.z * dz) / (dx * dx + dy * dy + dz * dz || 1)))
  return Math.hypot(a.x + k * dx, a.y + k * dy, a.z + k * dz) >= a.b.R - 30
}

export function groupFrame(s: RenderState, w: number, h: number) {
  if (s.shared?.camera !== 'group' || !s.f || s.view !== 'pad') return
  let left = 0,
    right = 0,
    low = 0,
    high = 0,
    front = 0,
    back = 0
  for (const peer of s.companions ?? []) {
    if (peer.pad || !visiblePeer(s.f, peer.at())) continue
    const range = distance(s.f, peer.at())
    if (range >= 2000) continue
    // Ease distant craft out of the frame before they become light markers.
    const k = Math.min(1, (2000 - range) / 1000)
    const weight = k * k * (3 - 2 * k)
    const p = crewOffset(peer, s.f, s.shared.pad)
    p.x *= weight
    p.y *= weight
    p.z *= weight
    left = Math.min(left, p.x)
    right = Math.max(right, p.x)
    low = Math.min(low, p.y)
    high = Math.max(high, p.y)
    front = Math.min(front, p.z)
    back = Math.max(back, p.z)
  }
  const span = Math.hypot(right - left, back - front) * localScale
  const vertical = (high - low) * localScale
  if (!span && !vertical) return
  return {
    x: ((right + left) * localScale) / 2,
    y: ((high + low) * localScale) / 2,
    z: ((front + back) * localScale) / 2,
    units:
      (s.camera.zoom / 0.32) * Math.min((w * 0.65) / (span + 18), (h * 0.52) / (vertical + 19 + span * 0.25)),
  }
}

export function pilotLabel(id: string, x: number, y: number, range: number, stale = false) {
  const tag = document.getElementById('tag-' + id)
  if (!tag) return
  tag.hidden = !(x > 0.04 && x < 0.96 && y > 0.05 && y < 0.94)
  if (tag.hidden) return
  const label =
    'P' +
    id.slice(5) +
    ' · ' +
    (stale ? 'Stale' : range < 1000 ? Math.round(range) + ' m' : (range / 1000).toFixed(1) + ' km')
  if (tag.textContent !== label) tag.textContent = label
  tag.style.left = x * 100 + '%'
  tag.style.top = y * 100 + '%'
}
