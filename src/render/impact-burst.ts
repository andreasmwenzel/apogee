import * as T from 'three'

export interface Burst {
  x: number
  y: number
  z: number
  radius: number
  age: number
  seed: number
  air: number
}

type Color = readonly [number, number, number]

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const mix = (a: number, b: number, t: number) => a + (b - a) * t
function smooth(a: number, b: number, x: number) {
  const t = clamp((x - a) / (b - a))
  return t * t * (3 - 2 * t)
}

// Sprite half-width in part radii. Vacuum sparks stop short of it.
const reach = 5
const sparkLag = 0.14
const emberLag = 0.025

// Sparks coast in vacuum and stall against air.
const travel = (t: number, air: number) => mix(t, (1 - Math.exp(-2.4 * t)) * 0.67, air)
const sparkLife = (h: number, air: number) => mix(0.45, 1, h) * mix(1.3, 0.95, air)

// Every length is in part radii, so one envelope drives both renderers.
// A large tank unfolds more slowly than a strut and throws more sparks.
// Vacuum fire thins and expands quickly. Only air leaves smoke.
export function burstShape(b: Burst) {
  const air = clamp(b.air)
  const scale = clamp(Math.log(Math.max(b.radius, 1e-6) / 0.25) / Math.LN10)
  const t = Math.max(0, b.age) / (0.62 + 0.5 * scale)
  const cool = clamp(t / mix(0.42, 0.78, air))
  return {
    air,
    scale,
    t,
    done: !(b.radius > 0) || t >= mix(1.3, 1.7, air),
    flash: Math.exp(-14 * t),
    fire: 0.6 + mix(2, 1.5, air) * (1 - Math.exp(-7 * t)),
    cool,
    glow: (1 - smooth(0.3, 1, cool)) * mix(0.7, 1, air),
    ring: 0.7 + mix(3, 1.9, air) * (1 - Math.exp(-mix(7, 5, air) * t)),
    shock: (1 - smooth(0.03, mix(0.3, 0.42, air), t)) * mix(0.28, 0.32, air),
    smoke: 0.9 + 0.9 * (1 - Math.exp(-2 * t)),
    haze: air * 0.5 * smooth(0.12, 0.5, t) * (1 - smooth(0.8, 1.7, t)),
    sparks: Math.round(10 + 14 * scale),
  }
}

// Stable unit float for one feature of one burst.
function unit(seed: number, i: number) {
  let h = Math.imul(seed ^ Math.imul(i + 1, 0x9e3779b1), 0x85ebca6b)
  h ^= h >>> 13
  h = Math.imul(h, 0xc2b2ae35)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

const allocate = (capacity: number) => {
  const geometry = new T.InstancedBufferGeometry()
  const quad = new T.PlaneGeometry(2, 2)
  geometry.setIndex(quad.index)
  geometry.setAttribute('position', quad.getAttribute('position'))
  const attribute = (name: string) => {
    const a = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    a.setUsage(T.DynamicDrawUsage)
    geometry.setAttribute(name, a)
    return a
  }
  return {
    capacity,
    geometry,
    place: attribute('place'),
    form: attribute('form'),
    mist: attribute('mist'),
    kind: attribute('kind'),
  }
}

// One instanced camera-facing sprite per burst. Fire, shock ring, sparks
// and smoke share a premultiplied pass, so light adds and soot occludes.
export function impactBursts(scene: T.Scene) {
  let pool = allocate(32)
  const material = new T.ShaderMaterial({
    transparent: true,
    premultipliedAlpha: true,
    depthWrite: false,
    vertexShader: `
      attribute vec4 place, form, mist, kind;
      varying vec2 p;
      varying vec4 shape, veil, base;
      void main(){
        shape=form; veil=mist; base=kind;
        p=position.xy*${reach}.;
        vec4 c=modelViewMatrix*vec4(place.xyz,1.);
        // Lift the sprite clear of neighbouring hull and keep its screen size.
        float d=length(c.xyz);
        float k=(d-min(1.3*place.w,.5*d))/max(d,1e-4);
        c.xyz*=k;
        c.xy+=p*place.w*k;
        gl_Position=projectionMatrix*c;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying vec4 shape, veil, base;
      float hash(vec2 v){return fract(sin(dot(v,vec2(127.1,311.7)))*43758.5453);}
      float noise(vec2 v){
        vec2 i=floor(v),f=fract(v);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),f.x),f.y);
      }
      float fbm(vec2 v){return .5*noise(v)+.3*noise(v*2.1+7.)+.2*noise(v*4.3+19.);}
      // 0 is a dull ember and 1 is white hot.
      vec3 heat(float k){
        vec3 c=mix(vec3(.45,.03,0.),vec3(1.,.33,.04),smoothstep(0.,.4,k));
        c=mix(c,vec3(1.,.74,.26),smoothstep(.35,.7,k));
        return mix(c,vec3(1.,.97,.86),smoothstep(.65,1.,k));
      }
      float travel(float t,float air){return mix(t,(1.-exp(-2.4*t))*.67,air);}
      // One spark per angular sector. Returns brightness and remaining heat.
      vec2 sparks(float r,float turn,float n,float salt,vec2 speed,float lag,float width){
        float t=veil.w, air=base.y;
        float id=min(floor(turn*n),n-1.);
        vec3 h=vec3(hash(vec2(id,salt)),hash(vec2(id+31.,salt)),hash(vec2(id+67.,salt)));
        float delta=(turn-(id+.2+.6*h.z)/n)*6.2831853;
        float along=r*cos(delta), across=r*sin(delta);
        float life=mix(.45,1.,h.y)*mix(1.3,.95,air);
        float v=mix(speed.x,speed.y,h.x);
        float head=v*travel(t,air), tail=v*travel(max(0.,t-lag),air);
        float w=max(width,1.1*fwidth(p.x));
        float body=smoothstep(tail-w,mix(tail,head,.8)+w,along)*(1.-smoothstep(head,head+1.5*w,along));
        float age=t/life;
        return vec2(body*exp(-across*across/(w*w))*(1.-smoothstep(.55,1.,age))*sqrt(width/w),1.-.8*age);
      }
      void main(){
        float r=length(p);
        float seed=base.x, air=base.y, t=veil.w, cool=shape.y;
        vec2 dir=p/max(r,1e-3);
        vec2 q=p+seed*vec2(37.,91.);
        // Turbulence flows outward and erodes the cooling shell.
        float grain=mix(1.2,2.5,(base.z-10.)/14.);
        float n=fbm(q*grain-dir*t*1.4);
        float gaps=smoothstep(.35,.75,fbm(q*grain*2.3+dir*t*.8+5.));
        float rr=r/shape.x;
        float body=(1.-smoothstep(.35,1.,rr+(n-.5)*(.5+.7*cool)))*(1.-.8*cool*gaps)*base.w;
        vec3 fire=heat(clamp((1.-1.05*cool)*(1.15-.75*rr)+(n-.5)*.5,0.,1.));
        fire=mix(fire,dot(fire,vec3(.4,.5,.1))*vec3(.92,.96,1.1),.3*(1.-air));
        vec3 light=fire*body;
        float turn=fract(atan(p.y,p.x)/6.2831853+seed);
        // Uneven rays keep the first frame from reading as a disc.
        float rays=1.+.9*r*(noise(vec2(turn*26.,seed*9.))*noise(vec2((1.-turn)*26.,seed*9.))-.2);
        light+=vec3(1.,.95,.86)*veil.x*(1.2*exp(-r*r/1.2)+.25/(1.+3.*r*r))*max(rays,0.);
        float band=(r-shape.z)/(mix(.04,.07,air)+.02*shape.z);
        light+=mix(vec3(.72,.84,1.),vec3(1.,.9,.74),air)*shape.w*exp(-band*band)*(.3+1.4*n);
        vec2 s=sparks(r,turn,base.z,seed*53.,vec2(1.5,3.6),${sparkLag},.03);
        light+=heat(s.y)*s.x*1.5;
        s=sparks(r,fract(turn+.37),floor(base.z*.6),seed*53.+9.,vec2(.5,1.6),${emberLag},.05);
        light+=heat(s.y*.8)*s.x;
        float sn=fbm(q*1.3+dir*t*.5+11.);
        float soot=veil.z*(1.-smoothstep(.25,1.,r/veil.y+(sn-.5)*.9));
        vec3 ash=mix(vec3(.07,.065,.07),vec3(.3,.26,.23),sn)+vec3(.5,.17,.03)*(1.-cool)*(1.-sn);
        float edge=1.-smoothstep(${reach - 0.8},${reach}.,r);
        gl_FragColor=vec4(light+ash*soot,clamp(soot+.55*body,0.,1.))*edge;
      }`,
  })
  material.forceSinglePass = true
  const sprites = new T.Mesh(pool.geometry, material)
  sprites.frustumCulled = false
  sprites.renderOrder = 3
  sprites.visible = false
  scene.add(sprites)
  return {
    draw(bursts: readonly Burst[]) {
      if (bursts.length > pool.capacity) {
        pool.geometry.dispose()
        pool = allocate(2 ** Math.ceil(Math.log2(bursts.length)))
        sprites.geometry = pool.geometry
      }
      let n = 0
      for (const b of bursts) {
        const s = burstShape(b)
        if (s.done) continue
        pool.place.setXYZW(n, b.x, b.y, b.z, b.radius)
        pool.form.setXYZW(n, s.fire, s.cool, s.ring, s.shock)
        pool.mist.setXYZW(n, s.flash, s.smoke, s.haze, s.t)
        pool.kind.setXYZW(n, unit(b.seed, 0), s.air, s.sparks, s.glow)
        n++
      }
      pool.geometry.instanceCount = n
      sprites.visible = n > 0
      if (!n) return
      for (const a of [pool.place, pool.form, pool.mist, pool.kind]) {
        a.clearUpdateRanges()
        a.addUpdateRange(0, n * 4)
        a.needsUpdate = true
      }
    },
    dispose() {
      scene.remove(sprites)
      pool.geometry.dispose()
      material.dispose()
    },
  }
}

const ramp: readonly Color[] = [
  [115, 8, 0],
  [255, 84, 10],
  [255, 189, 66],
  [255, 247, 219],
]

function heat(k: number, air: number): Color {
  const at = clamp(k) * 2.999,
    i = Math.floor(at),
    f = at - i
  const c = ramp[i].map((v, j) => mix(v, ramp[i + 1][j], f))
  // Thin vacuum fire reads paler and cooler.
  const pale = 0.3 * (1 - air),
    grey = 0.4 * c[0] + 0.5 * c[1] + 0.1 * c[2]
  return [
    mix(c[0], 0.92 * grey, pale),
    mix(c[1], 0.96 * grey, pale),
    mix(c[2], Math.min(255, 1.1 * grey), pale),
  ]
}

const paint = (c: Color, a: number) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`

function puff(g: CanvasRenderingContext2D, x: number, y: number, r: number, alpha: number) {
  g.globalAlpha = alpha
  g.transform(r, 0, 0, r, x, y)
  g.fillRect(-1, -1, 2, 2)
  g.transform(1 / r, 0, 0, 1 / r, -x / r, -y / r)
}

function glow(g: CanvasRenderingContext2D, stops: readonly [number, Color, number][]) {
  const fill = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  for (const [at, c, a] of stops) fill.addColorStop(at, paint(c, a))
  g.fillStyle = fill
}

// Canvas counterpart of the sprite. The caller translates to the burst.
export function drawBurst(ctx: CanvasRenderingContext2D, b: Burst, pixelsPerUnit: number) {
  const s = burstShape(b)
  const R = b.radius * pixelsPerUnit
  if (s.done || !(R > 0)) return
  const { t, air, cool } = s
  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  if (R * s.fire < 1.5) {
    // Too small to resolve. Leave one glint.
    ctx.fillStyle = paint(heat(1 - cool, air), Math.max(s.flash, s.glow))
    ctx.fillRect(-1, -1, 2, 2)
    ctx.restore()
    return
  }
  ctx.scale(R, R)
  const pixel = 1 / R
  if (s.haze > 0.004) {
    ctx.globalCompositeOperation = 'source-over'
    const lit: Color = [mix(52, 150, 1 - cool), mix(47, 70, 1 - cool), mix(46, 34, 1 - cool)]
    glow(ctx, [
      [0, lit, 0.75],
      [0.5, [58, 53, 52], 0.4],
      [1, [70, 64, 62], 0],
    ])
    for (let i = 0; i < 9; i++) {
      const a = unit(b.seed, 100 + i) * Math.PI * 2
      const d = s.smoke * (0.12 + 0.5 * unit(b.seed, 110 + i))
      const r = s.smoke * (0.22 + 0.3 * unit(b.seed, 120 + i))
      puff(ctx, Math.cos(a) * d, Math.sin(a) * d, r, s.haze * (0.5 + 0.5 * unit(b.seed, 130 + i)))
    }
    ctx.globalCompositeOperation = 'lighter'
  }
  if (s.glow > 0.004) {
    // Two cooling rates alternate between lobes so the ball mottles as it breaks up.
    for (let pass = 0; pass < 2; pass++) {
      const k = 0.92 - cool * (pass ? 1.25 : 0.85)
      glow(ctx, [
        [0, heat(k + 0.15, air), 1],
        [0.45, heat(k - 0.18, air), 0.6],
        [1, heat(k - 0.45, air), 0],
      ])
      const lobes = 4 + Math.round(2 * s.scale)
      for (let i = 0; i < lobes; i++) {
        const j = pass * 16 + i
        const a = ((i + pass * 0.5 + 0.7 * unit(b.seed, 200 + j)) / lobes) * Math.PI * 2
        const d = s.fire * (0.16 + 0.36 * unit(b.seed, 220 + j)) * (0.55 + 0.6 * cool)
        const r = s.fire * (0.3 + 0.24 * unit(b.seed, 240 + j)) * (1 - 0.5 * cool * unit(b.seed, 260 + j))
        puff(ctx, Math.cos(a) * d, Math.sin(a) * d, r, s.glow * (0.34 + 0.3 * unit(b.seed, 280 + j)))
      }
    }
    puff(ctx, 0, 0, s.fire * 0.55 * (1 - 0.6 * cool), 0.6 * s.glow * (1 - cool))
  }
  if (s.flash > 0.004) {
    glow(ctx, [
      [0, [255, 248, 226], 1],
      [0.3, [255, 244, 214], 0.95],
      [0.6, [255, 226, 178], 0.3],
      [1, [255, 200, 140], 0],
    ])
    puff(ctx, 0, 0, 2.3, s.flash)
  }
  if (s.shock > 0.004) {
    ctx.globalAlpha = 0.6 * s.shock
    ctx.strokeStyle = air > 0.5 ? '#ffe6bd' : '#b8d6ff'
    ctx.lineWidth = Math.max(pixel, mix(0.04, 0.07, air) + 0.02 * s.ring)
    ctx.beginPath()
    ctx.arc(0, 0, s.ring, 0, Math.PI * 2)
    ctx.stroke()
  }
  ctx.lineCap = 'round'
  const turn = unit(b.seed, 0)
  for (let layer = 0; layer < 2; layer++) {
    const count = layer ? Math.floor(s.sparks * 0.6) : s.sparks
    const lag = layer ? emberLag : sparkLag
    const width = layer ? 0.09 : 0.055
    for (let i = 0; i < count; i++) {
      const j = 300 + layer * 400 + i * 3
      const age = t / sparkLife(unit(b.seed, j), air)
      if (age >= 1) continue
      const v = layer ? mix(0.5, 1.6, unit(b.seed, j + 1)) : mix(1.5, 3.6, unit(b.seed, j + 1))
      const a = (turn + layer * 0.37 + (i + 0.2 + 0.6 * unit(b.seed, j + 2)) / count) * Math.PI * 2
      const head = v * travel(t, air),
        tail = v * travel(Math.max(0, t - lag), air)
      const w = Math.max(width, pixel)
      const x = Math.cos(a),
        y = Math.sin(a)
      ctx.globalAlpha = (1 - smooth(0.55, 1, age)) * Math.sqrt(width / w)
      ctx.strokeStyle = paint(heat((1 - 0.8 * age) * (layer ? 0.8 : 1), air), 1)
      ctx.lineWidth = w
      ctx.beginPath()
      ctx.moveTo(x * mix(tail, head, 0.45), y * mix(tail, head, 0.45))
      ctx.lineTo(x * head, y * head)
      ctx.stroke()
      if (layer) continue
      ctx.globalAlpha *= 0.45
      ctx.beginPath()
      ctx.moveTo(x * tail, y * tail)
      ctx.lineTo(x * head, y * head)
      ctx.stroke()
    }
  }
  ctx.restore()
}
