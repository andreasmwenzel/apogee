import { isMesh } from './resources.ts'
import type { Flight } from '../flight/sim.ts'
import type { rocket } from './rocket.ts'
import type { RenderState } from './scene.ts'
import * as T from 'three'
import { random } from './worlds.ts'

// A terminal flight freezes the trajectory. Continue the visual aftermath in
// local space at normal speed, independent of the warp used before impact.
export function breakup(scene: T.Scene) {
  const group = new T.Group(),
    flash = new T.PointLight(0xff983d, 0, 55)
  const rng = random(182),
    count = 340
  const seeds = Array.from({ length: count }, (_, i) => {
    const v = new T.Vector3(rng() - 0.5, rng() - 0.4, rng() - 0.5).normalize()
    return { v, spin: rng(), size: rng(), spark: i >= 110 }
  })
  const geo = new T.BufferGeometry()
  const pos = new T.Float32BufferAttribute(new Float32Array(count * 3), 3)
  geo.setAttribute('position', pos)
  geo.setAttribute(
    'seed',
    new T.Float32BufferAttribute(
      seeds.flatMap((s) => [s.spin, s.size, +s.spark]),
      3,
    ),
  )
  const uniform = { age: { value: 0 }, pixels: { value: 0 }, air: { value: 1 } }
  const smoke = new T.Points(
    geo,
    new T.ShaderMaterial({
      uniforms: uniform,
      transparent: true,
      depthWrite: false,
      vertexShader: `
   attribute vec3 seed;
   uniform float age,pixels,air;
   varying vec3 key;
   varying float life;
   void main(){
    vec4 p=modelViewMatrix*vec4(position,1.);
    gl_Position=projectionMatrix*p;
    key=seed;
    life=age/(.55+seed.y*(.48+air*1.65));
    float width=mix((1.6+seed.x*3.)*(.55+min(1.,age*1.9)),.06+seed.y*.14,seed.z);
    gl_PointSize=clamp(width*pixels/max(1.,-p.z),1.,350.);
   }`,
      fragmentShader: `
   varying vec3 key;
   varying float life;
   void main(){
     vec2 uv=gl_PointCoord-.5;
     float r=length(uv)*2.;
     float angle=atan(uv.y,uv.x);
     r+=.08*sin(angle*5.+key.y*45.+life*4.)+.045*cos(angle*11.+key.x*20.);
     float a=(1.-smoothstep(.12,1.,r))*(1.-smoothstep(.32,1.,life));
     vec3 fire=mix(vec3(1.,.97,.71),vec3(1.,.32,.035),smoothstep(.02,.39,life+.22*r));
     vec3 ash=mix(vec3(.12,.12,.14),vec3(.41,.36,.33),key.x);
     vec3 color=mix(fire,ash,smoothstep(.21,.49,life+key.x*.09));
     gl_FragColor=vec4(mix(color,vec3(1.,.72,.24),key.z),a);
   }`,
    }),
  )
  smoke.frustumCulled = false
  scene.add(group, flash, smoke)
  let source: Flight | null = null,
    shards: {
      piece: T.Mesh
      p: T.Vector3
      q: T.Quaternion
      velocity: T.Vector3
      axis: T.Vector3
      rate: number
    }[] = []
  return function update(s: RenderState, ship: ReturnType<typeof rocket>, height: number) {
    const active = s.breakup != null && !!s.f?.end && !s.f.wreck
    group.visible = smoke.visible = flash.visible = active
    ship.root.visible = !active
    if (!s.f?.end || s.breakup == null || s.f.wreck) {
      if (source) {
        group.clear()
        source = null
        shards = []
      }
      return
    }
    const t = s.breakup
    const nearGround = ['Impact', 'Landing gear failure'].includes(s.f.end)
    const air = s.f.b.H > 0 && s.f.q > 0
    if (source !== s.f) {
      source = s.f
      group.clear()
      ship.root.updateMatrixWorld(true)
      // Borrow the actual geometry and paint from the failed stack.
      shards = ship.body.children.filter(isMesh).map((o) => {
        const piece = new T.Mesh(o.geometry, o.material)
        o.matrixWorld.decompose(piece.position, piece.quaternion, piece.scale)
        group.add(piece)
        const velocity = new T.Vector3(
          rng() - 0.5,
          nearGround ? rng() * 0.7 : rng() - 0.5,
          rng() - 0.5,
        ).multiplyScalar(7 + rng() * 14)
        return {
          piece,
          velocity,
          p: piece.position.clone(),
          q: piece.quaternion.clone(),
          axis: velocity.clone().normalize(),
          rate: 3 + rng() * 5,
        }
      })
    }
    for (const { piece, velocity, p, q, axis, rate } of shards) {
      piece.position.copy(p).addScaledVector(velocity, t)
      if (nearGround) piece.position.y = Math.max(-ship.height * 0.45, piece.position.y - 5 * t * t)
      piece.quaternion.copy(q)
      piece.rotateOnWorldAxis(axis, t * rate)
    }
    flash.intensity = 1600 * Math.exp(-t * 5)
    uniform.age.value = t
    uniform.pixels.value = height * 1.75
    uniform.air.value = air ? 1 : 0
    seeds.forEach(({ v, spin, size, spark }, i) => {
      const dist = spark ? t * (7 + spin * 21) : (1 - Math.exp(-t * 3)) * (2 + size * 6)
      const fall = nearGround && spark ? 5 * t * t : 0
      const y = v.y * dist + (air && !spark ? 3 * t : 0) - fall
      pos.setXYZ(i, v.x * dist, nearGround ? Math.max(-ship.height * 0.45, y) : y, v.z * dist)
    })
    pos.needsUpdate = true
  }
}
