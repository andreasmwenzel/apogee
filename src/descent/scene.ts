import type { Paint } from '../render/palette.ts'
import { disposeMissionScene } from '../campaign/dispose.ts'
import type { Descent } from './flight.ts'
import * as T from 'three'
import { craft, outpost, surface } from './art.ts'
import { random } from '../render/worlds.ts'

function sky(color: number) {
  const globe = new T.Mesh(
    new T.SphereGeometry(1, 72, 48),
    new T.ShaderMaterial({
      uniforms: { sea: { value: new T.Color(color) } },
      vertexShader: `
    varying vec3 n;
    void main(){n=normal;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
      fragmentShader: `
    varying vec3 n;
    uniform vec3 sea;
    float hash(vec2 v){vec3 q=fract(vec3(v.xyx)*.123);
      q+=dot(q,q.yzx+31.74);return fract((q.x+q.y)*q.z);}
    float noise(vec2 p){
      vec2 i=floor(p),t=fract(p); t=t*t*(3.-2.*t);
      return mix(mix(hash(i),hash(i+vec2(1,0)),t.x),mix(hash(i+vec2(0,1)),hash(i+1.),t.x),t.y);}
    float weather(vec2 v){
      float f=0.,a=.52;
      for(int i=0;i<6;i++){
        f+=a*noise(v);
        v=mat2(1.66,1.28,-1.28,1.66)*v; a*=.52;
      }return f;}
    void main(){
      vec3 p=normalize(n);
      float d=dot(p,normalize(vec3(-1.,.52,-.36)));
      vec2 uv=p.xy+p.z*vec2(.35,-.13);
      float ground=weather(uv*5.);
      float cloud=weather(uv*vec2(6.,12.)+ground*3.1);
      vec3 land=mix(sea*.35,vec3(.37,.39,.33),smoothstep(.55,.6,ground));
      vec3 albedo=mix(land,vec3(1.),smoothstep(.42,.72,cloud));
      float edge=pow(1.-max(0.,dot(p,normalize(vec3(-.29,-.13,1.)))),3.);
      gl_FragColor=vec4(vec3(.004,.014,.04)+albedo*max(d,0.)+(sea+.26)*edge*smoothstep(-.15,.48,d),1.);
      #include <colorspace_fragment>
    }`,
    }),
  )
  const rng = random(637)
  const stars = new T.BufferGeometry().setAttribute(
    'position',
    new T.Float32BufferAttribute(
      Array.from({ length: 8400 }, () => rng() * 2 - 1),
      3,
    ),
  )
  const field = new T.Points(
    stars,
    new T.PointsMaterial({
      color: 0xabccee,
      size: 1.2,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.72,
      fog: false,
    }),
  )
  field.scale.set(970, 470, 1)
  return { globe, field }
}

function plume() {
  const jet = new T.Mesh(
    new T.PlaneGeometry(2, 1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      side: T.DoubleSide,
      uniforms: { time: { value: 0 } },
      vertexShader: `varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader: `varying vec2 v;uniform float time;
      void main(){
        float t=1.-v.y;
        float x=abs(v.x*2.-1.+.04*sin(30.*t-time*27.)*t);
        float core=1.-smoothstep(.0,.26+.55*t+.04*sin(t*31.),x);
        vec3 color=mix(vec3(.5,.9,1.),vec3(.25,.4,1.),t)+pow(core,3.)*vec3(1.,.8,.65);
        gl_FragColor=vec4(color,(1.-t*t)*core);
      }`,
    }),
  )
  jet.material.forceSinglePass = true
  return jet
}

function particles() {
  const rng = random(55)
  const seeds = Array.from({ length: 115 }, () => [rng() * 6.28, rng(), rng()])
  const points = new T.Points(
    new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(seeds.flat(), 3)),
    new T.ShaderMaterial({
      uniforms: { clock: { value: 0 }, power: { value: 0 }, crash: { value: 0 }, size: { value: 0 } },
      transparent: true,
      depthWrite: false,
      vertexShader: `
      uniform float clock,power,crash,size;
      varying float alpha,heat;
      void main(){
        float t=crash>0.?clock:fract(position.y+clock*.9);
        float r=crash>0.?t*(2.+position.z*12.):1.+t*(7.+position.z*12.);
        float h=crash>0.?max(0.,2.+t*position.y*10.-7.*t*t):.25+t*t*position.z*4.;
        heat=crash*max(0.,1.-t*.87);
        vec4 q=modelViewMatrix*vec4(r*cos(position.x),h,r*sin(position.x),1.);
        alpha=power*(1.-smoothstep(0.,crash>0.?1.5:1.,t));
        gl_Position=projectionMatrix*q;
        gl_PointSize=size*(crash>0.?1.+position.z*4.:1.+t*4.)/max(.1,-q.z);
      }`,
      fragmentShader: `
      varying float alpha,heat;
      void main(){float d=length(gl_PointCoord-.5);
      gl_FragColor=vec4(mix(vec3(.7,.66,.58),vec3(1.,.38,.07),heat)+heat*(1.-smoothstep(.0,.4,d)),alpha*(1.-smoothstep(.0,.5,d)));}
    `,
    }),
  )
  points.frustumCulled = false
  return points
}

export function makeView(paint: Paint, canvas: HTMLCanvasElement, f: Descent) {
  const context = canvas.getContext('webgl2', { antialias: true })
  if (!context) return
  const renderer = new T.WebGLRenderer({ canvas, context, antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5))
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(42, 1, 0.15, 3000)
  const { ground, fog, sun, water } = surface(f.level)
  const { globe, field } = sky(water)
  const ship = craft(paint),
    pad = outpost(paint, f),
    dust = particles()
  const key = new T.DirectionalLight(sun, 3.85)
  key.position.set(-54, 31, 21)
  key.castShadow = true
  Object.assign(key.shadow.camera, { left: -38, right: 38, top: 43, bottom: -36, near: 1, far: 142 })
  key.shadow.camera.updateProjectionMatrix()
  key.shadow.mapSize.set(1024, 1024)
  key.shadow.normalBias = 0.055
  const rim = new T.DirectionalLight(water, 2.4)
  rim.position.set(1, 0.3, -1)
  const light = new T.PointLight(0x6cdfeb, 0, 25)
  const main = plume(),
    side = plume()
  ship.add(main, side)
  scene.background = new T.Color(0x030917)
  scene.fog = new T.FogExp2(fog, 0.0023)
  scene.add(
    ground,
    ship,
    pad,
    key,
    rim,
    globe,
    field,
    dust,
    light,
    new T.HemisphereLight(0xb4d1ff, 0x504d5a, 1.02),
  )
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches
  const p = new T.Vector3()
  const project = (x: number, y: number, z = 0): [number, number] => {
    p.set(x, y, z).project(camera)
    return [((p.x + 1) * canvas.clientWidth) / 2, ((1 - p.y) * canvas.clientHeight) / 2]
  }
  let width: number,
    height: number,
    slow = 0,
    lastTime = 0
  function draw(w: number, h: number, t: number, end: number) {
    if (t - lastTime > 0.045) slow++
    else slow = Math.max(0, slow - 1)
    lastTime = t
    if (slow > 8 && renderer.getPixelRatio() > 0.7) {
      renderer.setPixelRatio(Math.max(0.7, renderer.getPixelRatio() * 0.8))
      slow = 0
    }
    if (w !== width || h !== height) {
      renderer.setSize(w, h, false)
      width = w
      height = h
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    const aspect = w / h
    const dist = Math.max(
      29,
      (f.y + 7.5) * (aspect < 0.8 ? 2.95 : 2.48),
      ((Math.abs(f.x) + 18) * 1.62) / aspect,
    )
    const targetY = f.y * 0.5 + 2.6
    const angle = 0.135 + 0.21 * Math.exp(-f.y / 14)
    const wobble = reduced ? 0 : f.phase === 'lost' ? Math.exp(-end * 4) * 0.015 : f.burn * 0.00075
    camera.position.set(
      f.x * 0.5 + dist * wobble * Math.sin(t * 49),
      targetY + dist * angle + dist * wobble * Math.cos(t * 38),
      dist,
    )
    camera.rotation.x = -Math.atan(angle)
    field.position.copy(camera.position)
    field.position.z -= 1780
    globe.position.set(Math.min(aspect * 0.32, 0.35) * 1200, 115, -1200).add(camera.position)
    globe.scale.setScalar(Math.min(0.156, aspect * 0.226) * 1200)
    globe.rotation.z = 0.07 + t * 0.001
    ship.visible = f.phase !== 'lost'
    ship.position.set(f.x, f.y + 0.11, 0)
    ship.scale.setScalar(1 + Math.min(1.38, f.y / 47))
    if (f.phase === 'landed') ship.position.y -= 0.29 * Math.sin(Math.min(1, end * 2.8) * Math.PI)
    ship.rotation.set(0, 0.22, f.lean * Math.min(1, f.y * 0.3), 'ZXY')
    const length = (5 + 3 * f.burn) * (0.96 + 0.04 * Math.sin(t * 71))
    main.visible = f.burn > 0
    main.scale.set(2.3, length, 1)
    const cant = f.level === 1 ? -0.398 : 0
    main.rotation.z = cant
    main.position.set((Math.sin(cant) * length) / 2, 0.45 - (Math.cos(cant) * length) / 2, 0)
    main.material.uniforms.time.value = t
    side.visible = Math.abs(f.jet) > 0.02
    side.rotation.z = (-Math.sign(f.jet) * Math.PI) / 2
    side.scale.set(0.8, 2.8, 1)
    side.position.set(-Math.sign(f.jet) * 3.5, 3, 0)
    side.material.uniforms.time.value = t
    const crash = f.phase === 'lost'
    light.position.set(f.x, f.y + 1, 0)
    light.color.set(crash ? 0xff580c : 0x7fceff)
    light.intensity = crash ? 450 * Math.exp(-end * 4) : f.burn * 57
    const u = dust.material.uniforms
    dust.position.x = f.x
    u.clock.value = crash ? end : t
    u.crash.value = Number(crash)
    u.power.value = crash
      ? 1
      : f.phase === 'landed'
        ? 0.38 * Math.exp(-end * 4)
        : Math.sqrt(f.burn) * Math.max(0, 1 - f.y / 15)
    u.size.value = h * renderer.getPixelRatio() * 1.9
    dust.visible = u.power.value > 0
    renderer.render(scene, camera)
  }
  return {
    draw,
    project,
    dispose() {
      disposeMissionScene(scene)
      key.shadow.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
    },
  }
}
