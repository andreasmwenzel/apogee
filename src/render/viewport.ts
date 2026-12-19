import { planetshine } from './orbital-light.ts'
import { wreckLayer } from './wreck.ts'
import { centerHeight } from './ground-clearance.ts'
import { plumeLayer } from './plumes.ts'
import { pads } from '../cooperative/pads.ts'
import type { Paint, Models } from './palette.ts'
import { discard, isMesh } from './resources.ts'
import { required } from '../required.ts'
import type { MapRenderer } from '../map/types.ts'
import type { Pose } from './eva-motion.ts'
import type { RenderState } from './scene.ts'
import type { Body } from '../world/system.ts'
import { canopyColor, canopies } from './canopies.ts'
import { engines } from '../flight/propulsion.ts'
import { groupFrame } from './crew-camera.ts'
import type { Flight } from '../flight/sim.ts'
import type { rocket } from './rocket.ts'
import { parallel } from '../vehicle/assembly.ts'
import { terraLandscape } from './terra-landscape.ts'
import { nearbyVessels } from './nearby.ts'
import { hangar } from './hangar.ts'
import { breakup } from './breakup.ts'
import { inertialBasis, surfaceBasis } from './planet-light.ts'
import { skyWorlds } from './globes.ts'
import { sunlight, positions, launchSite, mapTime } from '../world/ephemeris.ts'
import { station, range as stationRange } from '../flight/docking.ts'
import { ports } from '../approach/flight.ts'
import { meridian } from '../approach/station.ts'
import { outpost } from '../descent/art.ts'
import { approach as descent } from '../descent/flight.ts'
import { groundPoint } from '../world/ground.ts'
import { surfaceMotion } from '../flight/rotation.ts'
import { fieldTarget } from '../world/survey.ts'
import { astronaut } from './astronaut.ts'
import { surveyMarker, parachute, landscapePatch } from './hardware.ts'
import { hasTerrain, terrainAt, localElevation, localScale } from '../world/surface.ts'
import { systemScene } from '../map/map-scene.ts'
import { padHeight } from '../world/terra.ts'
import { gantry, padVehicle } from '../world/spaceport.ts'
import { spaceport } from './spaceport.ts'
import { horizon, type Scenery } from './horizon.ts'
import * as T from 'three'
import { padSteam } from './exhaust.ts'
import { assemblyBay } from './bay.ts'
import { vehicleLayer } from './vehicle-layer.ts'
import { random, terra } from './worlds.ts'
import { clamp, tau, measure, type Measurement } from '../flight/sim.ts'

function turntable(paint: Paint) {
  const group = new T.Group()
  function add(geometry: T.BufferGeometry, color: T.ColorRepresentation, y: number, lit = false) {
    const mesh = new T.Mesh(
      geometry,
      lit ? new T.MeshBasicMaterial({ color }) : new T.MeshPhongMaterial({ color }),
    )
    mesh.position.y = y
    group.add(mesh)
    return mesh
  }
  for (const [r, y, h, c] of [
    [4.6, -0.48, 0.55, 0x182335],
    [4.42, -0.19, 0.08, paint.illuminated],
    [4.52, -0.09, 0.18, 0x45566b],
    [3.75, 0.025, 0.05, 0x293749],
  ] as const) {
    add(new T.CylinderGeometry(r, r, h, 80), c, y, h === 0.08)
  }
  for (let i = 0; i < 36; i++) {
    const a = (tau * i) / 36
    const mark = add(
      new T.BoxGeometry(0.06, 0.02, i % 3 ? 0.17 : 0.43),
      i % 3 ? 0xb7d4ea : paint.primary,
      0.024,
      true,
    )
    mark.position.x = Math.sin(a) * 4.08
    mark.position.z = Math.cos(a) * 4.08
    mark.rotation.y = a
  }
  return group
}

function engineLight(ship: ReturnType<typeof rocket>, f: Flight | null, altitudeRatio: number) {
  for (const [i, flame] of ship.flames.entries()) {
    const booster = flame.userData.radial
    flame.visible =
      !!f?.thrust && (!parallel(f.stages[0]) || engines(f.stages).includes(f.stages[booster ? 0 : 1]))
    const heat = flame.visible && f ? Math.sqrt(f.throttle) : 0
    flame.userData.liner.emissive.setRGB(heat * 0.19, heat * 0.042, heat * 0.012)
    if (flame.visible && f) {
      const u = flame.uniforms
      u.clock.value = (f.t % 60) * 8 + i * 2
      u.power.value = f.throttle * (0.98 + 0.05 * Math.sin(f.t * 41 + i))
      u.expansion.value = f.b.H ? 1 - Math.exp(-6 * altitudeRatio) : 1
    }
  }
}
export function viewport(canvas: HTMLCanvasElement, images: Scenery, models: Models) {
  const context = canvas.getContext('webgl2', { alpha: true, antialias: true })
  if (!context) return null
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(1.5, window.devicePixelRatio || 1))
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.12, 120000)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  let crew: ReturnType<typeof astronaut> | null = null
  const canopyPool: ReturnType<typeof parachute>[] = []
  let depot: ReturnType<typeof meridian> | undefined,
    base: ReturnType<typeof outpost> | undefined,
    baseId: number
  const wake = new T.Mesh(
    new T.ConeGeometry(1.35, 5, 48, 1, true),
    new T.MeshBasicMaterial({
      color: 0xff6628,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
    }),
  )
  const beacon = surveyMarker()
  scene.add(wake, beacon.root)
  let patch: ReturnType<typeof landscapePatch> | undefined, patchBody: Body | undefined
  let bay: ReturnType<typeof hangar> | undefined
  const backdrop = 1
  const platform = models.create(turntable)
  platform.traverse((o) => o.layers.set(backdrop))
  platform.children.forEach((o) => (o.receiveShadow = true))
  const sky = horizon({ ...images, terra: required(terra) }),
    port = models.create(spaceport)
  scene.add(sky.mesh, port.site)
  for (const o of port.site.children) o.castShadow = o.receiveShadow = true
  port.tower.material.transparent = true
  const extensions = new T.Group()
  port.site.add(extensions)
  const trails = plumeLayer(scene)
  const steam: ReturnType<typeof padSteam>[] = []
  const smoke = padSteam()
  const ignition = new T.PointLight(0xff873d, 0, 17)
  scene.add(smoke, ignition)
  function renderCanopies(
    ship: ReturnType<typeof rocket>,
    f: Flight | null,
    m: Measurement | undefined,
    turn: number,
  ) {
    if (f && m)
      for (const panel of canopies(f)) {
        const color = canopyColor(panel.index, ship.models.paint.primary)
        let canopy = canopyPool.find((c) => !c.visible && c.color === color)
        if (!canopy) {
          canopy = parachute(color)
          canopyPool.push(canopy)
          scene.add(canopy)
        }
        canopy.visible = true
        const flow = surfaceMotion(f, m)
        canopy.scale.set(panel.scale, panel.length, panel.scale)
        canopy.position.set(0, ship.height * 0.46, 0).applyQuaternion(ship.root.quaternion)
        canopy.quaternion.setFromUnitVectors(
          new T.Vector3(0, 1, 0),
          new T.Vector3(-flow.vt, -flow.vr, flow.vn).normalize().applyAxisAngle(new T.Vector3(0, 1, 0), turn),
        )
        canopy.position.add(ship.root.position)
        if (ship.root.parent && ship.root.parent !== scene) canopy.position.add(ship.root.parent.position)
        canopy.rotateZ(panel.angle)
      }
  }
  const wrecks = wreckLayer(scene)
  const updateNearby = nearbyVessels(scene, localScale, discard, camera, (ship, flight) => {
    ship.root.position.set(0, 0, 0)
    wrecks.draw(ship, flight)
    const info = measure(flight)
    engineLight(ship, flight, info.alt / (flight.b.H || 2800))
    renderCanopies(ship, flight, info, 0)
  })
  const aftermath = breakup(scene)
  const skyLight = new T.HemisphereLight(0xd7e9ff, 0x788db8, 1)
  const sun = new T.DirectionalLight(0xffefd6, 3)
  const fill = new T.DirectionalLight(0xc0dcff, 0.6)
  const rim = new T.DirectionalLight(0xffb367, 2.4)
  rim.position.set(4, 2, -4)
  for (const light of [skyLight, sun, fill, rim]) light.layers.enable(backdrop)
  scene.add(platform, skyLight, sun, fill, rim)
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 24, bottom: -24, near: 1, far: 145 })
  sun.shadow.camera.updateProjectionMatrix()
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.normalBias = 0.027
  sun.shadow.bias = -0.00018
  const rng = random(814),
    stars = [],
    starlight = []
  for (let i = 0; i < 11200; i++) {
    const point = new T.Vector3().setFromSphericalCoords(36000, Math.acos(rng() * 2 - 1), tau * rng())
    stars.push(point.x, point.y, point.z)
    const shade = new T.Color([0xffd6b4, 0xaccdff, 0xd4e4ff, 0xf0f6ff][i % 4])
    const intensity = 0.065 + 0.93 * rng() ** 5
    starlight.push(shade.r * intensity, shade.g * intensity, shade.b * intensity)
  }
  const field = new T.Points(
    new T.BufferGeometry()
      .setAttribute('position', new T.Float32BufferAttribute(stars, 3))
      .setAttribute('color', new T.Float32BufferAttribute(starlight, 3)),
    new T.PointsMaterial({
      vertexColors: true,
      size: 1.6,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.75,
    }),
  )
  const limb = { value: 0 }
  field.material.onBeforeCompile = (shader) => {
    shader.uniforms.limb = limb
    shader.vertexShader =
      'uniform float limb;\n' +
      shader.vertexShader.replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nif(normalize(mat3(modelMatrix)*position).y < limb) gl_Position=vec4(2.,2.,2.,1.);',
      )
  }
  scene.add(field)
  const drawNeighbors = skyWorlds(scene, required(terra))
  let W: number, H: number
  const vehicle = vehicleLayer(scene, camera, discard)
  const assembly = assemblyBay(scene, camera, () => vehicle.current)
  // Keep even a distant vehicle easy to find against bright terrain.
  const reticle = new T.Group()
  for (let i = 0; i < 4; i++) {
    const arc = new T.RingGeometry(1, 1.12, 12, 1, (i * tau) / 4 + 0.24, 1.09)
    const mark = new T.Mesh(
      arc,
      new T.MeshBasicMaterial({ color: 0xff9f51, transparent: true, depthTest: false, depthWrite: false }),
    )
    mark.renderOrder = 20
    reticle.add(mark)
  }
  scene.add(reticle)
  function size(w: number, h: number) {
    if (W !== w || H !== h) {
      W = w
      H = h
      renderer.setSize(w, h, false)
    }
  }
  let drawSystem: MapRenderer | undefined,
    valley: ReturnType<typeof terraLandscape> | null = null
  const mist = new T.FogExp2(0x88acc7, 0.0028)

  scene.add(sun.target)
  const renderMap: MapRenderer = (g, camera, bodies, orbits, trajectory, preview, w, h, t, s, points) => {
    size(w, h)
    drawSystem ??= systemScene(renderer, required(terra))
    drawSystem(g, camera, bodies, orbits, trajectory, preview, w, h, t, s, points)
  }
  function render(
    s: RenderState,
    w: number,
    h: number,
    x: number,
    y: number,
    units: number,
    alt: number,
    m?: Measurement,
    pose?: Pose,
  ) {
    const ship = vehicle.current
    size(w, h)
    const f = s.f,
      build = s.view === 'build',
      cam = s.camera
    const onTerra = f?.landed && f.b.id === 2
    const primary = f?.b ?? s.bodies[s.site]
    const home = !build && primary.id === 2
    if (crew && (!f?.eva || crew.id !== s.explorer)) {
      discard(crew.root)
      crew = null
    }
    // Keep the full figure between the radar and walk controls in portrait.
    const portrait = w < h && !s.clean
    const altitude = pose?.cameraRise ?? 0
    // Keep the ground in view during hops, then follow the suit on long burns.
    const rise = 6 * Math.tanh(altitude / 6)
    const jumpFocus = altitude - rise * (portrait ? 0.12 : 0.32)
    const evaZoom = cam.zoom * (portrait ? 0.49 : 0.56)
    if (f?.eva) {
      crew ??= models.create(astronaut, s.explorer)
      if (crew.root.parent !== scene) scene.add(crew.root)
    }
    const stand = s.shared && home ? pads[s.shared.pad - 1] : undefined
    const point = f
      ? groundPoint(f)
      : { lon: (stand?.metres ?? 0) / primary.R, lat: 0, x: stand?.x ?? 0, z: 0, stretch: 1 }
    const { lon: surfaceAngle, lat: latitude, stretch } = point
    const longitudeScale = primary.R * stretch
    const terrain = f && m ? terrainAt(f.b, m, f.t) : 0
    const radar = Math.max(0, (m?.alt ?? alt) - terrain)
    const altitudeRatio = f ? radar / (f.b.H || 2800) : 0
    const basis = inertialBasis(m)
    if (!m && !build) {
      // Before launch the pad turns with its world as the system clock runs.
      const up = new T.Vector3()
        .copy(launchSite(primary, mapTime(s) + (stand ? stand.metres / (primary.R * primary.spin) : 0)))
        .normalize()
      const east = new T.Vector3(up.y, -up.x, 0).normalize()
      basis.setFromMatrix4(new T.Matrix4().makeBasis(east, up, east.clone().cross(up)))
    }
    const turn = surfaceBasis(basis, primary, f?.t ?? mapTime(s), surfaceAngle, radar)
    const upper = T.MathUtils.smoothstep(altitudeRatio, 0.055, 0.29)
    const stars = T.MathUtils.smoothstep(altitudeRatio, 0.3, 0.78)
    const followHorizon = T.MathUtils.smoothstep(altitudeRatio, 0, 0.58)
    const group = groupFrame(s, w, h)
    if (group) {
      units = group.units
      x = w / 2
      y = h / 2
    }
    const range = Math.max(5.5, h / (2 * units * Math.tan((camera.fov * Math.PI) / 360)))
    const deckHeight =
      (build ? required(s.bay).frameHeight / 2 : centerHeight(f, ship.height)) +
      (home ? padHeight : 0.12) +
      (m?.alt ?? alt) * localScale +
      (!f && stand ? stand.y : 0)
    const floor = build
      ? -1.48
      : Math.asin(clamp((1.05 - deckHeight + terrain * localScale) / range, -0.996, 0))
    const pullback = f ? Math.max(0, 0.6 / cam.zoom - 1) * stars : 0
    const planetDistance = f ? 1 + alt / f.b.R + pullback * 1.75 : 1
    const horizonAngle = Math.acos(1 / planetDistance)
    const overview = clamp(pullback / 4)
    const targetAngle =
      f?.landed && !f.fieldTrip
        ? f.eva
          ? 0.23
          : 0.14
        : build
          ? 0.105
          : Math.max(floor, (group && home ? 0.14 : home ? -0.035 : -0.124) * (1 - clamp(alt / 85))) +
            followHorizon * T.MathUtils.lerp(horizonAngle * 0.76, 1.545, overview)
    // Smooth automatic framing only. Drag and wheel input must stay direct.
    const follow = (cam.follow = T.MathUtils.lerp(
      cam.follow ?? targetAngle,
      targetAngle,
      build ? 1 : (cam.ease ?? 1),
    ))
    cam.minTilt = floor - follow
    cam.maxTilt = 1.545 - follow
    const elevation = clamp(follow + cam.tilt, floor, 1.545)
    if (!overview) cam.tilt = elevation - follow
    const distanceToDock = f?.b.id === 2 && f.orbit ? stationRange(f) : Infinity
    const dockView = 1 - T.MathUtils.smoothstep(distanceToDock, 24, 80)
    // Open the viewing angle as the airlock recedes, keeping the gap in profile.
    const berth = 1 - T.MathUtils.smoothstep(distanceToDock, 14, 18)
    const azimuth = cam.azimuth - dockView * (0.32 + 0.35 * berth)
    camera.position.setFromSphericalCoords(range * (1 + 0.15 * dockView), Math.PI / 2 - elevation, azimuth)
    // Each inner moon has one fixed outpost on its graded launch meridian.
    const lunar = primary.id >= 6 && primary.id <= 8 && !build
    const east = point.x * stretch,
      south = point.z
    port.site.position.set(-east, -deckHeight, -south)
    const rangeToSite = Math.hypot(east, south)
    const inValley = home && radar < 520
    if (inValley) {
      if (!valley) {
        valley = models.create(terraLandscape, discard, !!s.shared)
        scene.add(valley.root)
      }
      valley.root.scale.x = stretch
      valley.root.position.copy(port.site.position)
      valley.update(
        f?.findings,
        T.MathUtils.smoothstep(radar, 120, 520),
        !!f?.fieldTrip && !padVehicle(f),
        pose,
      )
    }
    if (valley) valley.root.visible = inValley
    scene.fog = inValley ? mist : null
    const atBase = lunar && radar < 900 && rangeToSite < 310
    if (base) base.visible = atBase
    if (atBase) {
      if (!base || baseId !== primary.id) {
        if (base) discard(base)
        baseId = primary.id
        base = models.create(outpost, descent(baseId - 6))
        base.scale.setScalar(0.78)
        scene.add(base)
      }
      base.position.set(-east, -deckHeight + 0.054, -south)
    }
    const padRadius: unknown = base?.userData.padRadius
    const surfaceHeight = (x: number, z: number) => {
      const ground = localElevation(primary, surfaceAngle, latitude, x, z)
      const pad =
        atBase &&
        base &&
        typeof padRadius === 'number' &&
        Math.hypot(x + east, z + south) < padRadius * base.scale.x
      return (pad ? 0.111 : lunar ? 0.013 : 0.115) - deckHeight + ground
    }
    const targetSite = f?.eva && fieldTarget(f)
    beacon.root.visible = !!targetSite && !targetSite.collected
    if (beacon.root.visible && targetSite && f) {
      beacon.root.position.set(targetSite.x, surfaceHeight(targetSite.x, targetSite.z), targetSite.z)
      beacon.diamond.rotation.y = f.t
      beacon.diamond.position.y = 1.45 + 0.12 * Math.sin(f.t * 3)
    }
    const aim = new T.Vector3()
    for (const canopy of canopyPool) canopy.visible = false
    const companion = updateNearby.update(s, m, 2 * centerHeight(f, ship.height))
    if (group) {
      aim.set(group.x, group.y, group.z)
      camera.position.add(aim)
    }
    if (companion) {
      aim.copy(companion.offset).multiplyScalar(localScale / 2)
      camera.position.add(aim)
    }
    port.lift.visible = port.bridge.visible = port.piston.visible = false
    if (onTerra && f.eva && valley && crew && pose) {
      valley.followCrew({
        f,
        cam,
        camera,
        crew,
        port,
        ship,
        aim,
        range,
        elevation,
        deckHeight,
        pose,
        evaZoom,
        jumpFocus,
      })
    } else if (crew && pose) {
      crew.walk(pose, surfaceHeight)
      const { x, z } = pose
      crew.root.position.set(x, surfaceHeight(x, z), z)
      const target = crew.root.position.clone().add(new T.Vector3(0, 1.1 + jumpFocus, 0))
      camera.position
        .setLength(Math.hypot(clamp(8.6 / evaZoom, 5, 84) + 0.86 * rise, rise * (portrait ? 0.85 : 2.12)))
        .add(target)
      aim.copy(target)
    }
    // A camera can be above the landing point but inside an uphill slope.
    // Check the entire line of sight in body-fixed ground coordinates.
    if (f && hasTerrain(f.b) && radar < 150 && !(home && f.eva)) {
      for (let i = 1; i <= 12; i++) {
        const t = i / 12
        const x = T.MathUtils.lerp(aim.x, camera.position.x, t)
        const z = T.MathUtils.lerp(aim.z, camera.position.z, t)
        const clearance = localElevation(f.b, surfaceAngle, latitude, x, z) - deckHeight + 0.65
        camera.position.y = Math.max(camera.position.y, aim.y + (clearance - aim.y) / t)
      }
    }
    camera.lookAt(aim)
    // Magnify the entire hangar from one viewpoint. Flight uses camera
    // distance for zoom, so restore its lens on leaving the workshop.
    camera.zoom = build ? cam.zoom : 1
    camera.aspect = w / h
    camera.setViewOffset(
      w,
      h,
      w / 2 - x + dockView * Math.min(w * 0.15, h * 0.152),
      h / 2 - y - dockView * h * 0.052,
      w,
      h,
    )
    camera.updateMatrixWorld()
    updateNearby.labels(s, h)
    if (companion) {
      for (const [id, point] of [
        ['ownTag', new T.Vector3()],
        ['otherTag', companion.offset.clone().multiplyScalar(localScale)],
      ] as const) {
        const tag = document.getElementById(id)
        if (!tag) continue
        point.project(camera)
        tag.style.left = (point.x + 1) * 50 + '%'
        tag.style.top = (1 - point.y) * 50 + '%'
        tag.hidden = point.z > 1
      }
    }
    reticle.visible = !!f && !onTerra && cam.zoom < 0.32
    if (reticle.visible) {
      reticle.quaternion.copy(camera.quaternion)
      reticle.scale.setScalar(ship.height * 0.56 + 8 / units)
      for (const mark of reticle.children)
        if (isMesh(mark) && !Array.isArray(mark.material))
          mark.material.opacity = clamp((0.32 - cam.zoom) * 9)
    }
    ship.root.position.set(0, 0, 0)
    if (build) {
      ship.root.position.set(s.bayFrame?.x ?? 0, required(s.bay).offsetY, s.bayFrame?.z ?? 0)
    }
    ship.root.rotation.set(0, (f?.yaw || 0) + (f && !f.landed ? turn : 0), -(f?.pitch || 0), 'YZX')
    ship.root.rotateY(f?.bank || 0)
    ignition.position.set(0, -ship.height / 2 - 0.85, 0).applyQuaternion(ship.root.quaternion)
    ignition.intensity = f?.thrust ? f.throttle * (6.5 + 0.4 * Math.sin(f.t * 42)) : 0
    for (const { jet, origin, axis, id, offset, direction: nozzle } of ship.jets) {
      const power = f?.jets?.[id]?.[axis] ?? 0
      jet.visible = Math.abs(power) > 0.01
      if (!jet.visible || !f) continue
      const direction = nozzle.clone().multiplyScalar(-Math.sign(power))
      jet.scale.y = Math.sqrt(Math.abs(power)) * (1 + 0.06 * Math.sin(41 * f.t))
      jet.position.copy(origin).addScaledVector(direction, offset + 0.625 * jet.scale.y)
      jet.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), direction)
    }
    engineLight(ship, f, altitudeRatio)
    if (depot) depot.group.visible = false
    if (f && m && distanceToDock < 4000) {
      if (!depot) {
        depot = models.create(meridian, ports[0])
        depot.group.scale.setScalar(0.45)
        scene.add(depot.group)
      }
      const p = station(f),
        dx = p.x - f.x,
        dy = p.y - f.y,
        dz = -f.z
      const offset = new T.Vector3(
        dx * m.ex + dy * m.ey,
        dx * m.ux + dy * m.uy + dz * m.uz,
        -dx * m.nx - dy * m.ny - dz * m.nz,
      ).normalize()
      const detached = Math.max(0, distanceToDock - 14)
      depot.group.visible = true
      depot.group.quaternion.setFromUnitVectors(new T.Vector3(0, 0, -1), offset)
      depot.group.position.copy(offset).multiplyScalar(ship.height * 0.5 + detached * localScale)
      depot.lights.color.setHex(f.docked ? 0x64ffc8 : 0xff962e)
      if (!f.docked && detached < 3) depot.lights.color.multiplyScalar(1 + 4 * Math.sin(f.t * 7) ** 2)
    }
    renderCanopies(ship, f, m, turn)
    wake.visible = !!f?.capsule && f.heatFlux > 15000
    if (wake.visible && f) {
      wake.quaternion.copy(ship.root.quaternion)
      wake.position.set(0, 0.9, 0).applyQuaternion(wake.quaternion)
      wake.material.opacity = clamp(f.heatFlux / 280000, 0, 0.68) * (0.94 + 0.06 * Math.sin(f.t * 33))
    }
    platform.position.copy(port.site.position)
    // Keep the pad beneath the rising vehicle until the orbital globe
    // has faded fully over the local surface. Cull it beyond the horizon.
    const local =
      upper < 1 &&
      (!f ||
        rangeToSite < localScale * f.b.R * horizonAngle + range + 80 ||
        (!!pose && Math.hypot(east + pose.x, south + pose.z) < 180))
    if (build && !bay) {
      bay = models.create(hangar)
      bay.root.traverse((o) => o.layers.set(backdrop))
      scene.add(bay.root)
    }
    if (bay) {
      bay.root.visible = build
      if (build) {
        bay.root.position.copy(platform.position)
        bay.update(camera)
      }
    }
    platform.visible = build
    port.site.visible = !build && local && !lunar
    extensions.visible = !!stand
    if (stand && !extensions.children.length) {
      for (const { x, y } of pads.slice(1)) {
        const station = new T.Group()
        station.add(port.deck.clone(), port.tower.clone())
        station.position.set(x, y, 0)
        extensions.add(station)
      }
    }

    const towerDir = Math.atan2(gantry.x + (stand?.x ?? 0) - east, gantry.z - south)
    const inline = clamp((Math.cos(azimuth - towerDir) - 0.89) / 0.088)
    port.tower.material.opacity =
      onTerra && f.eva
        ? 1
        : (1 - upper) * (1 - inline * clamp((1.04 - elevation) / 0.24) * clamp((52 - alt) / 25))
    port.tower.visible = port.tower.material.opacity > 0.01
    const rocky = !home && hasTerrain(primary) && !build && radar < 1300
    if (
      rocky &&
      (patchBody !== primary ||
        !patch ||
        radar < 80 !== patch.close ||
        Math.abs(surfaceAngle - patch.lon) * patch.east > patch.spacing / 2 ||
        Math.abs(latitude - patch.lat) * primary.R > patch.spacing / 2)
    ) {
      if (patch) discard(patch)
      patch = landscapePatch(primary, point, localScale, radar < 80)
      patchBody = primary
      scene.add(patch)
    }
    if (patch) {
      patch.visible = !!rocky
      if (rocky) {
        for (const o of patch.children)
          if (isMesh(o) && !Array.isArray(o.material))
            o.material.opacity = 1 - T.MathUtils.smoothstep(radar, 280, 1300)
        patch.scale.x = longitudeScale / patch.east
        patch.position.set(
          (patch.lon - surfaceAngle) * longitudeScale * localScale,
          -deckHeight + (lunar ? 0.013 : local ? -0.08 : 0.12),
          (patch.lat - latitude) * primary.R * localScale,
        )
      }
    }

    const heightAbove =
      deckHeight +
      camera.position.y +
      (home ? -terrain * localScale : local ? 5.3 : -0.12) +
      pullback * 1.75 * primary.R * localScale
    const distanceFromSurface = Math.max(0.01, heightAbove)
    const dip = Math.acos(1 / (1 + distanceFromSurface / (primary.R * localScale)))
    limb.value = -Math.sin(dip)
    const t = mapTime(s)
    const points = positions(s.bodies, t)
    const light = sunlight(s.bodies, primary, t, f ?? launchSite(primary, t), points)
    const primaryLight = sunlight(s.bodies, primary, t, null, points)
    const ray = new T.Vector3().copy(light).applyMatrix3(basis.clone().transpose())
    const day = T.MathUtils.smoothstep(ray.y, -0.16, 0.24)
    crew?.illuminate(ray, day * light.visibility, primary.id === 2)
    // Exposure adapts between inner and outer planets. Direct illumination
    // still falls to zero in umbra. Hangar lights are confined to assembly.
    const exposure = clamp((s.bodies[2].D / light.distance) ** 0.34, 0.52, 1.35)
    const dusk = (1 - T.MathUtils.smoothstep(ray.y, 0, 0.44)) * (1 - stars)
    sun.target.position.copy(aim)
    sun.position.copy(ray).multiplyScalar(65).add(aim)
    mist.color.set(0x15233c).lerp(new T.Color(0x88acc7), day)
    sun.intensity = light.visibility * exposure * (3.7 - 0.8 * dusk)
    sun.color.set(0xfff6e8).lerp(new T.Color(0xffa461), dusk * 0.84)
    const bounce = f && m && primary.id ? planetshine(ray.y, Math.min(1, primary.R / m.r)) : 0
    const ambient = 0.09 + light.visibility * 0.09 + bounce * 0.15
    skyLight.intensity = (1 - stars) * (0.44 + 0.87 * day) + stars * ambient
    // Reflected daylight from the planet fills the underside of the craft.
    if (build || local || rocky) fill.position.set(-4, 1, 3)
    else fill.position.set(0, -1, 0)
    fill.intensity = stars * bounce * exposure * 1.05
    rim.intensity = 0
    if (build) {
      sun.position.set(50, 30, 36)
      sun.intensity = 2.6
      sun.color.set(0xffecd3)
      fill.intensity = 1.15
      rim.intensity = 3.4
      skyLight.intensity = 1.54
    } else if (companion) {
      fill.position.set(-4, 1, 3)
      fill.intensity += 1.1
      rim.intensity = 1.9
      skyLight.intensity += 0.48
    } else if (dockView) {
      fill.position.set(-4, 1, 3)
      fill.intensity += dockView * 1.3
      rim.intensity = 1.7 * dockView
    } else if (local || onTerra) {
      // Floodlights at Meridian keep night launches readable.
      fill.intensity = 1.45 + (1 - day) * 1.2
      rim.intensity = 1.55 + (1 - day) * 1.4
    } else if (crew) {
      fill.intensity = 1.15
      rim.intensity = 1.2
    } else if (rocky) fill.intensity = 0.46
    sun.castShadow = !build && light.visibility > 0.01 && (radar < 70 || stars > 0.5)
    const shadowSize = stars > 0.5 ? 12 : 32
    const sc = sun.shadow.camera
    if (sc.right !== shadowSize) {
      Object.assign(sc, { left: -shadowSize, right: shadowSize, top: shadowSize, bottom: -shadowSize })
      sc.updateProjectionMatrix()
    }
    const nightSky = (1 - day) * 0.85
    drawNeighbors(s, camera, primary, points, t, basis, limb.value)
    field.quaternion.setFromRotationMatrix(new T.Matrix4().setFromMatrix3(basis.clone().transpose()))
    sky.update(
      s,
      camera,
      alt,
      {
        upper,
        stars,
        dip,
        scale: localScale,
        distanceFromSurface,
        ray,
        light,
        primaryLight,
        basis,
        points,
      },
      port.site.position,
    )
    trails(
      s,
      m,
      ship.height,
      (h * renderer.getPixelRatio() * camera.projectionMatrix.elements[5]) / 2,
      day,
      turn,
    )
    let used = 0
    function steamAt(cloud: ReturnType<typeof padSteam>, deck: typeof stand, altitude: number, time: number) {
      cloud.visible = true
      cloud.position.copy(platform.position)
      if (deck) {
        cloud.position.x += deck.x
        cloud.position.y += deck.y
      }
      cloud.position.y += 0.72
      const u = cloud.uniforms
      u.size.value = h * renderer.getPixelRatio() * 4.45
      u.day.value = day
      u.opacity.value = 1 - clamp((altitude - 40) / 60)
      const cycles = (time + 0.64) * 0.27
      u.phase.value = cycles % 1
      u.rise.value = Math.min(1, cycles)
    }
    smoke.visible = false
    if (!build && local && f?.thrust && alt < 100) steamAt(smoke, stand, alt, f.t)
    if (home && local)
      for (const peer of s.companions ?? []) {
        const other = peer.at()
        if (peer.pad || !other.thrust || other.b !== primary) continue
        const deck = pads[Number(peer.id.slice(5)) - 1]
        const clearance = measure(other).alt - deck.y / localScale
        if (clearance >= 100 || Math.abs(groundPoint(other).x - deck.x) > 20) continue
        if (!steam[used]) {
          const cloud = padSteam()
          scene.add(cloud)
          steam.push(cloud)
        }
        steamAt(steam[used++], deck, clearance, other.t)
      }
    for (let i = used; i < steam.length; i++) steam[i].visible = false
    field.position.copy(camera.position)
    field.visible = !build && (stars > 0 || nightSky > 0.01)
    field.material.opacity = 0.75 * Math.max(stars, nightSky)
    aftermath(s, ship, h * renderer.getPixelRatio())
    wrecks.draw(ship, f, s.breakup ?? s.shared?.wreckAge, f?.landed ? 0 : turn)
    wrecks.flush()
    if (f?.fieldTrip && !padVehicle(f)) ship.root.visible = false
    assembly.update(build ? s.bay : undefined, w, h)
    // The hangar is scenery. A low drag should never bury hardware under
    // the floor. All working parts still share one camera and depth buffer.
    if (build) {
      camera.layers.set(backdrop)
      renderer.render(scene, camera)
      camera.layers.set(0)
      renderer.autoClear = false
      renderer.clearDepth()
    }
    renderer.render(scene, camera)
    renderer.autoClear = true
  }
  const evaRay = new T.Raycaster()
  function pickEva(x: number, y: number) {
    if (!crew) return
    evaRay.setFromCamera(new T.Vector2((2 * x) / W - 1, 1 - (2 * y) / H), camera)
    const targets: T.Object3D[] = valley?.root.visible ? [...valley.targets] : []
    if (vehicle.current.root.visible) targets.push(vehicle.current.body)
    if (beacon.root.visible) targets.push(beacon.root)
    const hit = evaRay.intersectObjects(targets, true)[0]
    let object: T.Object3D | null | undefined = hit?.object
    while (object && !targets.includes(object)) object = object.parent
    let nearest = hit?.distance ?? Infinity
    const site: unknown = object?.userData.site
    let id = object === beacon.root ? 'sample' : typeof site === 'string' ? site : object ? 'home' : null
    if (valley?.root.visible) {
      const ray = evaRay.ray.clone()
      ray.applyMatrix4(valley.root.matrixWorld.clone().invert())
      for (const rock of valley.outcrops) {
        const p = ray.intersectBox(rock.box, new T.Vector3())
        if (p && p.applyMatrix4(valley.root.matrixWorld).distanceTo(evaRay.ray.origin) < nearest) {
          nearest = p.distanceTo(evaRay.ray.origin)
          id = rock.id
        }
      }
    }
    return id
  }
  return {
    pickEva,
    pickLoose: assembly.pick,
    grab: assembly.grab,
    model: vehicle.model,
    render,
    pick: (x: number, y: number) => vehicle.pick(x, y, W, H),
    project: (...point: [number, number, number]) => vehicle.project(point, W, H),
    renderMap,
  }
}
