import type { Host, NodeAxis } from './controllers.ts'
import { required } from '../required.ts'
import { localVector, sunlight } from '../world/ephemeris.ts'
import { presetOffset, times } from '../ui/light/model.ts'
import { mapTarget } from '../map/sandbox.ts'
import { canPlan } from '../flight/maneuvers.ts'
import { clamp, measure } from '../flight/sim.ts'
import { chart, w, h } from '../render/scene.ts'

export function createNavigation({
  s,
  send,
  save,
  paint,
  invalidate,
  newSession,
}: Host<'s' | 'send' | 'save' | 'paint' | 'invalidate' | 'newSession'>) {
  function resetCamera() {
    s.zoom = 1
    delete s.camera.bayFocus
    Object.assign(s.camera, { zoom: 1, azimuth: 0, tilt: 0 })
  }
  function selectTarget(value: string | number, mode: string, instant = false) {
    const object = mapTarget(s, value)
    const id = object?.b.id ?? Number(value)
    const b = s.bodies[id]
    if (!b) return
    s.objectId = object?.id
    s.selected = id
    s.editingNode = false
    if (object && object.kind !== 'debris' && value !== 'active') s.showTraffic = true
    const zoom =
      mode === 'select'
        ? 'center'
        : object
          ? 'object'
          : mode === 'inspect' && b.children.length
            ? 'near'
            : 'surface'
    s.mapMode = 'selection'
    chart.focus(s, id, zoom, instant, object?.id ?? id)
    invalidate()
  }
  function focus(mode: string, instant = false) {
    if (mode === 'selection') return selectTarget(s.objectId ?? s.selected, 'inspect', instant)
    s.objectId = null
    if (mode === 'track') s.selected = required(s.f).b.id
    const id =
      mode === 'system'
        ? 0
        : mode === 'track'
          ? required(s.f).b.id
          : mode === 'near'
            ? s.bodies[s.selected].parent || s.selected
            : s.selected
    s.mapMode = mode
    chart.focus(s, id, mode, instant)
    invalidate()
  }
  function editNode(axis: NodeAxis, amount: number) {
    if (!send('node', { axis, amount })) return
    s.editingNode = true
    paint()
    invalidate()
  }
  function focusDebris() {
    const f = required(s.f)
    s.objectId = 'active'
    s.selected = f.b.id
    chart.focus(s, s.selected, 'debris', true, 'active')
  }
  function openMap() {
    const first = s.view !== 'map'
    if (first) s.mapFrom = s.view
    s.editingNode = !!s.f?.node
    s.view = 'map'
    s.selected = s.f?.b.id ?? s.site
    if (s.showDebris && s.f) return focusDebris()
    focus(s.f ? 'track' : s.bodies[s.site].parent ? 'near' : 'system', first)
  }
  function zoom(ratio: number, x?: number, y?: number, direct = false) {
    if (s.view === 'map') {
      const picked = chart.zoom(1 / ratio, x, y, direct)
      if (x != null && picked && picked !== s.selected && !s.editingNode) {
        s.objectId = null
        s.selected = picked
        paint()
      }
      return
    }
    // Pick one focal point when zooming in from the full view. Keep it
    // through the return trip so reversing the gesture restores the framing.
    if (s.view === 'build' && s.zoom <= 1.0001 && s.zoom * ratio > 1.0001)
      s.camera.bayFocus = x == null || y == null ? undefined : { x: x / w, y: y / h }
    s.zoom = clamp(s.zoom * ratio, s.f ? 0.12 : 0.3, s.f ? 4 : 2.1)
    invalidate()
    paint()
  }
  function navigate(a: string) {
    if (a === 'pad' || a === 'closeMap') {
      if (s.view === 'build' || (s.view === 'map' && s.mapFrom === 'build' && a === 'pad')) resetCamera()
      if (s.shared && !s.f && s.view === 'build') s.camera.zoom = s.zoom = 0.42
      s.view = a === 'closeMap' && s.mapFrom === 'build' && !s.f ? 'build' : 'pad'
    }
    if (a === 'build' && !s.f) {
      s.view = 'build'
      resetCamera()
      s.camera.azimuth = 0.23
    }
    // The cockpit also uses the pad view. Only preflight navigation moves the draft.
    if (!s.f && (a === 'pad' || a === 'build')) {
      s.workshopView = a
      save()
    }
    if (a === 'map') openMap()
    if (a === 'system' || a === 'near') focus(a)
    if (a === 'track' && s.f) selectTarget('active', 'magnify')
    if (a === 'surface') selectTarget(s.objectId ?? s.selected, 'magnify')
    if (a === 'follow') {
      if (chart.following !== null) chart.release()
      else selectTarget(s.objectId ?? s.selected, 'select')
    }
    if (a === 'debris' && s.f) {
      s.showDebris = !s.showDebris
      if (s.showDebris) focusDebris()
      else selectTarget('active', 'magnify', true)
      invalidate()
    }
    if (a === 'traffic') {
      s.showTraffic = !s.showTraffic
      if (!s.showTraffic && s.objectId && !s.objectId.startsWith('debris-') && s.objectId !== 'active')
        selectTarget(s.selected, 'inspect')
    }
    if (a === 'north') chart.north()
    if (a === 'orientSol') chart.orientSol(s)
    if (a === 'ground') {
      s.grid = true
      const track = s.f?.b.id === s.selected && canPlan(s.f)
      focus(track ? 'track' : 'surface', true)
      chart.ground(s, track)
    }
    if (a === 'fitNode' && s.f?.node) {
      s.mapMode = 'track'
      s.objectId = null
      s.selected = required(s.f).b.id
      chart.focus(s, required(s.f).b.id, 'plan')
    }
    if (
      a === 'system' ||
      a === 'near' ||
      a === 'surface' ||
      a.startsWith('select-') ||
      a.startsWith('inspect-')
    )
      s.editingNode = false
    for (const op of ['select', 'inspect', 'magnify']) {
      if (a.startsWith(op + '-')) selectTarget(a.slice(op.length + 1), op)
    }
    if (a === 'site' && !s.f && s.selected && s.selected !== 4) {
      s.site = s.selected
      s.workshopView = s.view = 'pad'
      resetCamera()
      save()
    }
    if (a === 'details') s.details = !s.details
    if (a === 'resetZoom') {
      if (s.view === 'build') {
        s.bayFrame = null
        save()
      }
      if (s.view === 'map') {
        chart.north()
        if (s.showDebris && s.f) return focusDebris()
        focus(s.f ? 'track' : 'system')
      } else resetCamera()
    }
  }

  function updateView(a: string) {
    if (a === 'inspector') s.minimap = !s.minimap
    if (a.startsWith('select-') || a === 'map') s.minimap = false
    if (a === 'worldData') s.worldData = !s.worldData
    if (a === 'controls') s.controls = !s.controls
    if (a === 'cinema' && s.view === 'pad') s.clean = !s.clean
    if (a === 'pause' || a === 'restart' || a === 'map') s.clean = false
    if (a === 'lighting') s.lightPanel = !s.lightPanel
    if (a === 'conditions') s.conditions = !s.conditions
    if (a === 'grid') s.grid = !s.grid
    if (a.startsWith('epoch-') && !s.system && !s.f) {
      const time = times.find(([key]) => key === a.slice(6))
      if (!time) return
      s.offset = presetOffset(s.bodies[2], time[0], s.clock)
      newSession()
      save()
    }
    if (['pad', 'map', 'build', 'site', 'restart', 'closeMap', 'restoreFlight', 'loadFlight'].includes(a)) {
      s.conditions = false
      s.lightPanel = false
    }
    if (a === 'faceSun' && s.f) {
      const f = s.f
      const d = localVector(sunlight(f.bodies, f.b, f.t, f), measure(f))
      s.camera.azimuth = Math.atan2(-d.x, -d.z) + 0.16
      s.camera.tilt = -Math.asin(d.y) - (s.camera.follow || 0)
      s.lightPanel = false
    }
  }
  return { updateView, resetCamera, editNode, openMap, selectTarget, focus, zoom, navigate }
}
