import { required } from '../required.ts'
import * as T from 'three'
import { terra, random } from '../render/worlds.ts'

export function firmament() {
  const c = document.createElement('canvas')
  c.width = 2048
  c.height = 1024
  const g = required(c.getContext('2d')),
    rng = random(124)
  g.fillStyle = '#020610'
  g.fillRect(0, 0, c.width, c.height)
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < 440; i++) {
    const x = rng() * 2048,
      y = 650 - 0.28 * x + 210 * Math.sin(x * 0.004) + 260 * (rng() - 0.5)
    const r = 12 + rng() ** 2 * 260
    const glow = g.createRadialGradient(x, y, 0, x, y, r)
    glow.addColorStop(0, i % 2 ? '#30588c0e' : '#795c870b')
    glow.addColorStop(1, '#0c213900')
    g.fillStyle = glow
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 6400; i++) {
    const x = rng() * c.width,
      y = rng() * c.height,
      b = rng() ** 5
    g.fillStyle = i % 7 ? '#acdcff' : '#ffdbb3'
    g.globalAlpha = 0.24 + 0.76 * rng()
    const size = 0.45 + 1.55 * b
    g.fillRect(x, y, size, size)
    if (b > 0.9) {
      const glow = g.createRadialGradient(x, y, 0, x, y, 6)
      glow.addColorStop(0, '#8cbfff55')
      glow.addColorStop(1, '#387fff00')
      g.fillStyle = glow
      g.fillRect(x - 6, y - 6, 12, 12)
    }
  }
  const stars = new T.CanvasTexture(c)
  stars.wrapS = T.RepeatWrapping
  return stars
}

// The disc, atmospheric scattering and sun use the same tangent point.
// Work in display color values, including for the painted surface map.
export function horizon() {
  const albedo = new T.Texture()
  albedo.wrapS = T.RepeatWrapping
  albedo.anisotropy = 4
  const u = {
    aspect: { value: 1 },
    clock: { value: 0 },
    chapter: { value: 0 },
    level: { value: 0 },
    albedo: { value: albedo },
    stars: { value: firmament() },
  }
  const mesh = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      uniforms: u,
      depthTest: false,
      depthWrite: false,
      vertexShader: `
      varying vec2 v;
      void main(){v=uv;gl_Position=vec4(position.xy,1.,1.);}
    `,
      fragmentShader: `
      varying vec2 v;
      uniform float aspect,clock,chapter,level;
      uniform sampler2D stars,albedo;
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));
        a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      float crater(vec2 coord){
        vec2 id=floor(coord);
        float r=.05+.28*pow(hash(id),1.7);
        vec2 local=(fract(coord)-.43-.16*vec2(hash(id+3.),hash(id-9.)))/r;
        float l=length(local);
        float light=dot(normalize(local+vec2(.001)),vec2(.72,.69));
        return (.08-.275*light)*(1.-smoothstep(.68,.98,l))
              +(.15+.18*light)*(1.-smoothstep(.0,.28,abs(l-1.)));
      }
      void main(){
        vec2 p=v*vec2(aspect,1.);
        float portrait=1.-smoothstep(.75,1.15,aspect);
        float dock=1.-smoothstep(.0,1.,abs(chapter-1.));
        float lunar=smoothstep(1.,2.,chapter);
        float frost=lunar*step(1.5,level);
        float radius=mix(1.91,1.06,portrait)+.18*dock;
        vec2 center=vec2(aspect*1.19,-radius+.71+.06*dock+.055*portrait);
        vec2 d=(p-center)/radius;
        float altitude=length(d)-1.;
        float arc=mix(.29,.17,portrait)+.08*dock+.11*lunar+.016*sin(clock*.08);
        vec2 sunlight=vec2(-sin(arc),cos(arc));
        vec2 delta=p-(center+sunlight*(radius+.002));
        float sun=length(delta)*(1.+.55*portrait);
        vec2 st=vec2(p.x*.5+.00085*clock+.045*chapter,v.y);
        vec3 sky=texture2D(stars,st).rgb;
        sky*=.94+.10*hash(floor(p*950.));
        sky+=vec3(.025,.059,.11)*exp(-abs(altitude)*3.);
        vec3 color=sky;
        if(altitude<0.){
          vec3 n=vec3(d,sqrt(max(0.,1.-dot(d,d))));
          vec3 pole=normalize(vec3(.72,.62,.1));
          vec3 east=normalize(cross(pole,vec3(0.,0.,1.)));
          vec3 meridian=cross(east,pole);
          vec2 uv=vec2(.58+atan(dot(n,east),dot(n,meridian))*.159155+.0018*clock+.12*chapter,
                       .5+asin(dot(n,pole))*.31831);
          vec3 texel=texture2D(albedo,uv).rgb;
          vec3 detail=texture2D(albedo,fract(uv*vec2(5.,2.5)+vec2(.2,.11))).rgb;
          float fine=texture2D(albedo,fract(uv*vec2(16.,7.))).g;
          float cloud=smoothstep(.16,.93,texel.r)*(.45+.52*detail.g+.45*fine);
          float land=smoothstep(-.1,.15,texel.g-texel.b);
          float daylight=dot(n,vec3(.46,.58,-.63))+.19*dock;
          float day=smoothstep(-.17,.42,daylight);
          vec3 ocean=mix(vec3(.022,.078,.16),vec3(.075,.36,.69),day);
          vec3 planet=mix(ocean,vec3(.24,.39,.51)*(.18+.82*day),land)*(.61+.63*texel.b);
          vec3 clouds=mix(vec3(.068,.152,.286),vec3(.92,.95,.99),day);
          clouds+=vec3(.30,.12,.006)*exp(-abs(daylight)*9.);
          color=mix(planet,clouds,cloud);
          vec2 grid=uv*vec2(7100.,3600.);
          float city=hash(floor(grid/15.));
          float light=step(.71,city)*step(.51,hash(floor(grid)))*(1.-smoothstep(.04,.54,length(fract(grid)-.5)));
          color+=vec3(1.,.64,.29)*light*land*(1.-day)*1.05;
          color+=vec3(.14,.22,.28)*pow(1.-n.z,4.);
          if(lunar>.0) {
            float rock=.33*texel.r+.38*texel.g+.29*detail.g;
            vec2 field=uv*vec2(73.,36.);
            float relief=crater(field)+.59*crater(field*2.85)+.3*crater(field*8.);
            float brightness=day*(.27+.6*rock+.14*fine+relief);
            vec3 surface=mix(vec3(.066,.073,.103),vec3(.89,.85,.79),brightness);
            if(level>.5){
              float fissure=abs(rock-.48+.06*relief);
              if(level<1.5){
                surface=mix(vec3(.13,.047,.04),vec3(.67,.26,.15),brightness)
                    +vec3(1.,.21,.028)*exp(-65.*fissure)*smoothstep(.33,.74,detail.g);
              } else {
                surface=mix(vec3(.048,.135,.24),vec3(.67,.94,1.),brightness)
                    +vec3(.16,.76,1.)*exp(-48.*fissure)*.36;
              }
            }
            color=mix(color,surface,lunar);
          }
        }
        float h=abs(altitude);
        vec3 air=vec3(.06,.29,.81)*exp(-h*46.)+vec3(.22,.51,.8)*exp(-h*290.)+vec3(.59,.62,.5)*exp(-h*740.);
        float dawn=exp(-abs(delta.x)*4.)*(1.-dock-frost);
        color=mix(color,color*vec3(1.,.68,.48),dawn);
        air=mix(air,vec3(1.,.62,.28)*(air.y*1.35+air.z*.5),dawn);
        color+=air*(1.-.95*lunar);
        float glint=exp(-sun*6.)*.61+exp(-sun*25.)*.88+exp(-sun*85.)*1.7;
        float flare=exp(-abs(delta.y)*565.)*exp(-abs(delta.x)*4.)*.63;
        vec3 glow=mix(vec3(1.,.49,.14),vec3(.45,.77,1.),dock+frost);
        color+=glow*(glint+flare*.84);
        color=mix(color,vec3(1.),1.-smoothstep(.009,.017,sun));
        color*=mix(.59,1.,min(1.,smoothstep(.02,.62,v.x)+portrait*.62));
        color*=.38+.62*smoothstep(.0,.32,v.y);
        gl_FragColor=vec4(color,1.);
      }
    `,
    }),
  )
  mesh.renderOrder = -10
  mesh.frustumCulled = false
  let loaded = false
  return {
    mesh,
    update(time: number, aspect: number, chapter: number, level: number) {
      if (!loaded && terra?.complete && terra?.naturalWidth) {
        albedo.image = terra
        albedo.needsUpdate = true
        loaded = true
      }
      u.clock.value = time
      u.aspect.value = aspect
      u.chapter.value = chapter
      u.level.value = level
    },
    dispose() {
      albedo.dispose()
      u.stars.value.dispose()
    },
  }
}
