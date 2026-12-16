import type { RenderState } from './scene.ts'
import type { Measurement } from '../flight/sim.ts'
import type { Body } from '../world/system.ts'
import * as T from 'three'
import { globe } from './worlds.ts'
import { planetLight, setShadow, geographicMatrix, type Point } from './planet-light.ts'
import { direction, localVector, sunlight } from '../world/ephemeris.ts'

// Reuse meshes and textures in each view. Flight uses the local tangent frame,
// and the map uses the inertial frame. Globe normals follow that same basis.
export function globes(scene: T.Scene, terra: HTMLImageElement) {
  const worlds = new Map<number, ReturnType<typeof createWorld>>()
  const sphere = new T.SphereGeometry(1, 72, 48)
  function createWorld(b: Body) {
    const tex: T.IUniform<T.Texture | null> = { value: null }
    const uniforms = {
      tex,
      bodyFrame: { value: new T.Matrix3() },
      sun: { value: new T.Vector3() },
      air: { value: b.H ? 1 : 0 },
      terra: { value: b.id === 2 },
      star: { value: b.id === 0 },
      limb: { value: -2 },
      grid: { value: false },
      casterRadius: { value: 0 },
      caster: { value: new T.Vector3() },
      sunSlope: { value: 0 },
    }
    const material = new T.ShaderMaterial({
      uniforms,
      vertexShader: `
       varying vec3 normalWorld,eye;
       void main(){
        vec4 v=modelMatrix*vec4(position,1.);
        normalWorld=position;
        eye=cameraPosition-v.xyz;
        gl_Position=projectionMatrix*viewMatrix*v;
       }`,
      fragmentShader: `
       uniform mat3 bodyFrame;
       uniform vec3 sun;
       uniform float air,limb;
       uniform bool star,terra,grid;
       uniform sampler2D tex;
       varying vec3 normalWorld,eye;
       ${planetLight}
       void main(){
         if(-normalize(eye).y<limb)discard;
         vec3 n=normalize(normalWorld),p=bodyFrame*n;
         vec2 uv=sphereUV(p);
         float rim=clamp(1.-dot(n,normalize(eye)),0.,1.);
         vec3 base=texture2D(tex,uv).rgb;
         vec3 color=shadePlanet(base,uv,dot(n,sun),rim,air,terra,surfaceSun(n,sun));
         if(star) color=mix(vec3(1.,.97,.75),vec3(1.,.48,.13),rim*.76)+.13*base;
         if(grid){
           vec2 lines=(uv-vec2(.375,.5))*vec2(12.,6.);
           vec2 d=abs(fract(lines+.5)-.5)/max(fwidth(lines),vec2(.00001));
           float eq=1.-smoothstep(.3,1.35,abs(p.z)/max(fwidth(p.z),.00001));
           float meridian=step(0.,p.y)*(1.-smoothstep(.25,1.2,abs(p.x)/max(fwidth(p.x),.00001)));
           color=mix(color,vec3(.60,.86,1.),.22*(1.-smoothstep(.1,1.,min(d.x,d.y)))*(1.-rim));
           color=mix(color,vec3(.48,.94,1.),.55*max(eq,meridian)*(1.-rim));
         }
         gl_FragColor=vec4(color,1.);
       }`,
    })
    return Object.assign(new T.Mesh(sphere, material), { uniforms, resolution: 0 })
  }
  function world(b: Body, r: number) {
    let mesh = worlds.get(b.id)
    if (!mesh) {
      mesh = createWorld(b)
      worlds.set(b.id, mesh)
      scene.add(mesh)
    }
    const size = r > 56 ? 384 : 80
    if (mesh.resolution < size || (b.id === 2 && terra.naturalWidth && mesh.resolution !== Infinity)) {
      const image = b.id === 2 && terra.naturalWidth ? terra : globe(b, size, true)
      const map = new T.CanvasTexture(image)

      map.wrapS = T.RepeatWrapping
      map.anisotropy = 4
      mesh.uniforms.tex.value?.dispose()
      mesh.uniforms.tex.value = map
      mesh.resolution = image === terra ? Infinity : size
    }
    return mesh
  }

  function hide() {
    for (const mesh of worlds.values()) mesh.visible = false
  }
  function show(
    body: Body,
    r: number,
    s: Pick<RenderState, 'bodies'>,
    t: number,
    points: Point[],
    localToInertial?: T.Matrix3,
  ) {
    const mesh = world(body, r)
    mesh.visible = true
    const u = mesh.uniforms
    u.bodyFrame.value.copy(geographicMatrix(body, t))
    if (localToInertial) u.bodyFrame.value.multiply(localToInertial)
    if (body.id) {
      const light = sunlight(s.bodies, body, t, null, points)
      u.sun.value.copy(light)
      if (localToInertial) u.sun.value.applyMatrix3(localToInertial.clone().transpose())
      setShadow(u, s.bodies, body, points, light, localToInertial)
    }
    return mesh
  }
  return { show, hide }
}

export function skyWorlds(scene: T.Scene, terra: HTMLImageElement) {
  const globesInSky = globes(scene, terra)
  return function update(
    s: RenderState,
    camera: T.PerspectiveCamera,
    m: Measurement | undefined,
    primary: Body,
    points: Point[],
    t: number,
    basis: T.Matrix3,
    limb: number,
  ) {
    globesInSky.hide()
    if (s.view === 'build') return
    const observer = new T.Vector3().copy(points[primary.id]).add(s.f || { x: 0, y: primary.R, z: 0 })
    for (const b of s.bodies.slice(1)) {
      if (b === primary) continue
      const ray = direction(observer, points[b.id])
      const radius = b.R / ray.distance
      if (radius < 0.00065) continue
      const local = localVector(ray, m)
      if (local.y + radius < limb) continue
      // Compress depth only, preserving angular size and the ordering of
      // nearby moons. Stay inside the star field and beyond local geometry.
      const distance = 4000 + Math.log1p(ray.distance / 1e5) * 1600
      const mesh = globesInSky.show(b, radius * 1400, s, t, points, basis)
      mesh.position.copy(local).multiplyScalar(distance).add(camera.position)
      mesh.scale.setScalar(distance * radius)
      mesh.uniforms.limb.value = limb
    }
  }
}
