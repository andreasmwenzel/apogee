import { mapCamera } from '../src/map/camera.ts'
import assert from 'node:assert/strict'
import test from 'node:test'
import { FlightRoom } from '../src/cooperative/room.ts'
import { DebrisView } from '../src/cooperative/debris-view.ts'
import { mapObjects, selectedObject, type MapState } from '../src/map/sandbox.ts'
import { required } from '../src/required.ts'
import { stationRun } from './harness/station/scenario.ts'

void test('optional map tracks one stable ID beyond the flight camera range and drops expired pieces', () => {
  const room = new FlightRoom(),
    pilot = room.join()
  stationRun(room, pilot)
  const f = required(pilot.session.state.f)
  const field = Array.from(room.debris.field(room.active()).values())
  field[0].piece.z += 4000
  const viewer = new DebrisView()
  const state: MapState = { f, selected: f.b.id, bodies: f.bodies }
  const data = { tick: 0, debris: { put: field, remove: [] } }
  viewer.receive(data)
  state.mapDebris = viewer.frame(f, 0, true)
  assert.equal(mapObjects(state, 0).length, 1)
  state.showDebris = true
  state.objectId = 'debris-' + field[0].id
  assert.equal(mapObjects(state, 0).filter((o) => o.vertices.length).length, 1)
  assert.equal(selectedObject({ ...state, f: { ...f } }, 0)?.state.z, field[0].piece.z)
  viewer.receive({ tick: 1, debris: { put: [], remove: [field[0].id] } })
  state.mapDebris = viewer.frame(f, 1, true)
  assert.equal(selectedObject(state, 0), undefined)
})

void test('an empty debris view keeps metre zoom through pan and zoom out', () => {
  const room = new FlightRoom(),
    pilot = room.join()
  stationRun(room, pilot)
  const f = required(pilot.session.state.f)
  const s: MapState = { f, selected: f.b.id, bodies: f.bodies, showDebris: true }
  const chart = mapCamera()
  chart.size(1200, 800)
  chart.focus(s, s.selected, 'debris', true, 'active')
  chart.zoom(0.5, 700, 400, true)
  assert.equal(chart.span, 190)
  chart.pan(10, 20)
  chart.zoom(4, 700, 400, true)
  chart.zoom(0.01, 700, 400, true)
  assert.equal(chart.span, 40)
})
