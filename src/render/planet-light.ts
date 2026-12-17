import type { Measurement } from '../flight/sim.ts'
import type { Body } from '../world/system.ts'
import { rotate } from '../flight/rotation.ts'
import { Matrix3, Matrix4, MathUtils, Vector3, type Vector3Like } from 'three'
import { shadowCaster, geographic, type sunlight } from '../world/ephemeris.ts'

export type Point = Vector3Like
type Sunlight = ReturnType<typeof sunlight>
interface ShadowUniforms {
  casterRadius: { value: number }
  caster: { value: Vector3 }
  sunSlope: { value: number }
}

// Columns transform a vector from inertial space to geographic space.
// Using the same transformation for map pixels, horizon rays and instruments
// keeps a landmark under the same longitude at every camera distance.
export function geographicMatrix(b: Body, t: number) {
  const a = geographic(b, t, { x: 1, y: 0, z: 0 }),
    c = geographic(b, t, { x: 0, y: 1, z: 0 }),
    d = geographic(b, t, { x: 0, y: 0, z: 1 })
  return new Matrix3().set(a.x, c.x, d.x, a.y, c.y, d.y, a.z, c.z, d.z)
}
export function inertialBasis(m?: Measurement | null) {
  const basis = new Matrix3()
  if (m) basis.set(m.ex, m.ux, -m.nx, m.ey, m.uy, -m.ny, 0, m.uz, -m.nz)
  return basis
}
// Near the surface, orient the local camera axes along the body-fixed
// terrain grid. Tilt makes these differ from inertial east and south.
export function surfaceBasis(basis: Matrix3, b: Body, t: number, lon: number, radar: number) {
  if (radar >= 2600) return 0
  const east = rotate(b, { x: Math.cos(lon), y: -Math.sin(lon), z: 0 }, (b.epoch ?? 0) + t)
  const local = new Vector3().copy(east).applyMatrix3(basis.clone().transpose())
  const turn = Math.atan2(local.z, local.x) * (1 - MathUtils.smoothstep(radar, 1300, 2600))
  basis.multiply(new Matrix3().setFromMatrix4(new Matrix4().makeRotationY(-turn)))
  return turn
}

export function setShadow(
  u: ShadowUniforms,
  bodies: Body[],
  body: Body,
  points: Point[],
  light: Sunlight,
  basis: Matrix3 | null | undefined,
) {
  const caster = shadowCaster(bodies, body, points, light)
  u.casterRadius.value = caster?.r ?? 0
  if (!caster) return
  u.caster.value.copy(caster)
  if (basis) u.caster.value.applyMatrix3(basis.clone().transpose())
  u.sunSlope.value = Math.tan(light.radius)
}
export const planetLight = `
  uniform vec3 caster;
  uniform float casterRadius,sunSlope;
  // The soft edge widens as the blocker moves farther from the surface.
  float surfaceSun(vec3 n,vec3 sunDirection){
    if(casterRadius<=0.) return 1.;
    vec3 delta=caster-n;
    float along=dot(delta,sunDirection);
    if(along<=0.) return 1.;
    float offset=length(delta-along*sunDirection);
    float radius=max(.000001,along*sunSlope);
    float fraction=min(1.,casterRadius/radius);
    float penumbra=smoothstep(abs(casterRadius-radius),casterRadius+radius,offset);
    return 1.-fraction*fraction*(1.-penumbra);
  }
  vec2 sphereUV(vec3 n){
    return vec2(atan(n.x,n.y)*.159154943+.375,.5-asin(clamp(n.z,-1.,1.))*.318309886);
  }
  float hashCity(vec2 p){
    vec3 h=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
    h+=dot(h,h.yzx+33.33);
    return fract((h.x+h.y)*h.z);
  }
  float settlement(vec2 uv, vec3 land){
    vec2 p=uv*vec2(2400.,1200.);
    float region=hashCity(floor(p/19.));
    float urban=hashCity(floor(p));
    float coast=smoothstep(.0,.09,land.g-land.b*.89)*(1.-smoothstep(.53,.73,land.r));
    float star=1.-smoothstep(.03,.47,length(fract(p)-.5));
    float width=length(fwidth(p));
    float lit=mix(star*step(.74,urban),.073,smoothstep(.35,1.6,width));
    return coast*smoothstep(.69,.94,region)*lit;
  }
  vec3 shadePlanet(vec3 albedoColor,vec2 uv, float cosine,float rim,float air,bool ocean,float illumination){
    float light=max(0.,cosine);
    float direct=smoothstep(-.009,.055,cosine)*illumination;
    float twilight=smoothstep(-.16,.12,cosine)*illumination;
    vec3 floorLight=vec3(.052,.079,.148);
    vec3 golden=mix(vec3(1.22,.64,.39),vec3(1.),smoothstep(.0,.32,light)*.95);
    vec3 surface=albedoColor*(floorLight+mix(vec3(1.),golden,air)*direct*(.16+.93*pow(light,.43)));
    if(ocean){
      surface+=vec3(1.,.61,.22)*settlement(uv,albedoColor)*(1.-twilight)*1.45;
    }
    float scattering=pow(rim,3.)*air;
    vec3 sunset=vec3(1.,.32,.075)*exp(-abs(cosine)*12.)*illumination;
    surface=mix(surface,vec3(.22,.55,1.)*(.04+.94*twilight)+sunset,scattering*.78);
    return surface+pow(rim,14.)*air*(vec3(.46,.75,1.)*(.09+.6*twilight)+sunset);
  }
`
