import { coverage, coastWidth, coastHeight } from '../world/coast.ts'
import { afloat } from '../world/terra.ts'
import type { sunlight } from '../world/ephemeris.ts'
import { mapTime } from '../world/ephemeris.ts'
import type { RenderState } from './scene.ts'
import { planetLight, setShadow, geographicMatrix } from './planet-light.ts'
import * as T from 'three'
import { clamp } from '../flight/sim.ts'
import { globe, terrainTile, random } from './worlds.ts'

export interface Scenery {
  pad: HTMLImageElement
  sky: HTMLImageElement
  atlas: HTMLImageElement
}
interface Layers {
  upper: number
  stars: number
  dip: number
  scale: number
  distanceFromSurface: number
  ray: T.Vector3Like
  light: ReturnType<typeof sunlight>
  primaryLight: ReturnType<typeof sunlight>
  basis: T.Matrix3
  points: T.Vector3Like[]
}

// An angular panorama at infinity, sampled by the same world-space rays as
// the foreground geometry. A pitched camera can see the zenith and nadir.
export function horizon(images: Scenery & { terra: HTMLImageElement }) {
  const tex = (im: HTMLImageElement) => {
    const t = new T.Texture(im)
    // A wrapped coordinate jumps from 1 to 0. Automatic mip selection
    // interprets that jump as extreme minification along a one-pixel seam.
    t.generateMipmaps = false
    t.minFilter = T.LinearFilter
    if (im.naturalWidth) t.needsUpdate = true
    else im.addEventListener('load', () => (t.needsUpdate = true), { once: true })
    return { value: t }
  }
  // Mipmapped noise keeps the shoreline and small ripples stable at grazing angles.
  const rng = random(7128)
  const noise = new T.DataTexture(
    Uint8Array.from({ length: 256 * 256 }, () => rng() * 256),
    256,
    256,
    T.RedFormat,
  )
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.magFilter = T.LinearFilter
  noise.minFilter = T.LinearMipMapLinearFilter
  noise.generateMipmaps = true
  noise.needsUpdate = true
  const land = new T.DataTexture(coverage, coastWidth, coastHeight, T.RedFormat)
  land.wrapS = T.RepeatWrapping
  land.minFilter = land.magFilter = T.LinearFilter
  land.needsUpdate = true
  const albedo: T.IUniform<T.Texture | null> = { value: null }
  const u = {
    relief: { value: noise },
    landMask: { value: land },
    albedo,
    basis: { value: new T.Matrix3() },
    inertial: { value: new T.Matrix3() },
    sunlight: { value: new T.Vector3() },
    solarRadius: { value: 0 },
    solarVisible: { value: 1 },
    casterRadius: { value: 0 },
    caster: { value: new T.Vector3() },
    sunSlope: { value: 0 },
    planetSun: { value: new T.Vector3() },

    clock: { value: 0 },
    radius: { value: 1 },
    recovery: { value: false },
    eye: { value: new T.Vector2() },
    coast: tex(images.pad),
    clouds: tex(images.sky),
    star: { value: false },
    rock: tex(images.atlas),
    tile: { value: new T.Vector2() },
    terra: { value: true },
    ascent: { value: 0 },
    units: { value: 1 },
    upperSky: { value: 0 },
    vacuum: { value: 0 },
    dip: { value: 0 },
    air: { value: 0 },
    ground: { value: new T.Vector3() },
    tint: { value: new T.Color() },
  }
  const mesh = new T.Mesh(
    new T.BoxGeometry(2, 2, 2),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      depthTest: false,
      uniforms: u,
      vertexShader: `
    varying vec3 ray;
    void main(){
      ray=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    }`,
      fragmentShader: `
  varying vec3 ray;
  uniform sampler2D coast,clouds,rock,relief;
  uniform sampler2D albedo,landMask;
  uniform float radius,clock;
  uniform mat3 basis,inertial;
  uniform vec3 sunlight;
  uniform float solarRadius,solarVisible;
  uniform vec3 planetSun;
  ${planetLight}
  uniform bool terra,recovery,star;
  uniform vec2 eye;
  uniform vec2 tile;
  uniform float units,ascent,upperSky,vacuum,dip,air;
  uniform vec3 ground,tint;
  float mirror(float x){return 1.-abs(fract(.5*x)*2.-1.);}
  vec3 sampleSky(sampler2D tex, float x, float y){
    return texture2D(tex,vec2(clamp(x,.003,.997),1.-clamp(y,.003,.997))).rgb;
  }
  // Overlap the ends in the same direction. Reflecting at the seam
  // creates a conspicuous symmetrical cloud as the camera turns.
  vec3 panorama(sampler2D tex,float x,float y){
    float t=fract(x)*.8;
    return mix(sampleSky(tex,t+.8,y),sampleSky(tex,t,y),smoothstep(.01,.19,t));
  }
  float sampleField(vec2 p){
    return texture2D(relief,p/256.).r;
  }
  float terrain(vec2 p){
    float h=0.;
    float weight=.54;
    for(int i=0;i<6;i++){
      h+=weight*(sampleField(p)-.5);
      p=mat2(1.62,1.24,-1.24,1.62)*p+vec2(17.,39.);
      weight*=.48;
    }
    return h;
  }
  // One analytic sphere covers the close camera, the limb and orbital
  // overview. The near root is evaluated without subtractive cancellation.
  float hit(vec3 d,float h,float r){
    float k=h*(2.*r+h);
    float tangent=-d.y*(r+h);
    return k/max(.001,tangent+sqrt(max(0.,tangent*tangent-k)));
  }
  vec3 coastSurface(vec3 d,float azimuth,float below,float travel){
    vec2 p=ground.xz+d.xz*travel;
    float r=length(p);
    vec3 normal=normalize(vec3(eye.x,radius+ground.y,eye.y)+d*travel);
    vec2 uv=sphereUV(basis*normal);
    float landFraction=texture2D(landMask,vec2(uv.x,1.-uv.y)).r;
    float ridges=terrain(p*.015+27.);
    float fine=sampleField(p*.55);
    float shoal=landFraction-.35+.18*ridges*smoothstep(.22,.65,landFraction);
    // Match the northern beach in the air as the terrain mesh fades.
    float inland=p.y+154.+.24*p.x-12.*sin(p.x*.04);
    float beach=clamp(inland*.007,-.19,.135)+.15*ridges*smoothstep(0.,65.,abs(inland));
    shoal=mix(beach,shoal,smoothstep(420.,960.,r));
    vec2 nearPoint=eye+d.xz*travel;
    float distanceToPod=length(nearPoint);
    float surf=shoal+.012*(fine-.5);
    vec3 water=mix(vec3(.026,.16,.36),vec3(.055,.44,.62),smoothstep(-.33,-.055,shoal));
    water=mix(water,vec3(.24,.79,.77),smoothstep(-.085,.0,shoal));
    float wave=sampleField(p*vec2(.24,1.2)+ridges);
    water+=.058*(wave-.5)+.04*ridges;
    float reflection=max(0.,dot(reflect(d,normalize(vec3(.052*(fine-.5),1.,.09*(wave-.5)))),sunlight));
    water+=vec3(1.,.64,.32)*pow(reflection,300.)*(.36+wave*wave)*solarVisible;
    water=mix(water,vec3(.88,.97,.99),.75*(1.-smoothstep(.001,.010,abs(surf+.006))));
    if(recovery && distanceToPod<10.){
      // Use local coordinates to keep contact detail precise on large worlds.
      float noise=sampleField(nearPoint*11.)-.5;
      float front=distanceToPod+noise*.13;
      float pulse=sin(front*19.-clock*3.4+noise*3.);
      float foam=(1.-smoothstep(1.08,1.38,front))*.88;
      foam+=.46*smoothstep(.38,1.,pulse)*exp(-max(0.,front-1.15)*.93);
      float shadow=length(nearPoint+vec2(.72,.42));
      water*=1.-.66*(1.-smoothstep(.5,2.7,shadow));
      water=mix(water,vec3(.82,.96,1.),clamp(foam,0.,1.));
    }
    vec3 land=mix(vec3(.08,.24,.21),vec3(.40,.57,.29),clamp(.5+1.6*ridges+.35*(fine-.5),0.,1.));
    land=mix(vec3(.96,.82,.57),land,smoothstep(.005,.032,surf));
    vec3 surface=mix(water,land,smoothstep(-.002,.003,surf));
    return mix(surface,vec3(.49,.69,.88),1.-exp(-travel*.00022));
  }
  // Clip each ray to the near patch of a spherical weather layer. Distances
  // use the same scene units per metre as the shoreline and camera.
  vec4 cloudLayer(vec3 d,float groundDistance){
    vec4 clearAir=vec4(0.,0.,0.,1.);
    float low=850.*units,high=1950.*units;
    if(ground.y>high && d.y>=0.)return clearAir;
    float r=radius+ground.y;
    float b=r*d.y;
    float outer=b*b+(high-ground.y)*(2.*radius+high+ground.y);
    if(outer<=0.)return clearAir;
    float start=max(0.,-b-sqrt(outer)),stop=-b+sqrt(outer);
    float inner=b*b+(low-ground.y)*(2.*radius+low+ground.y);
    if(inner>0.){
      float enter=-b-sqrt(inner),leave=-b+sqrt(inner);
      if(ground.y<low) start=max(start,leave);
      else if(enter>0.) stop=min(stop,enter);
    }
    if(groundDistance>0.)stop=min(stop,groundDistance);
    if(stop<=start || start>units*170000.)return clearAir;
    float span=min(stop-start,units*24000.);
    vec3 color=vec3(0.);
    float transmission=1.;
    vec3 center=vec3(0.,r,0.);
    for(int i=0;i<7;i++){
      vec3 p=center+d*(start+span*(float(i)+.5)/7.);
      float h=(length(p)-radius-low)/(high-low);
      vec3 q=basis*p/(units*4900.);
      vec2 st=q.xz+q.y*vec2(.34,.67)+vec2(mod(clock*.002,256.),0.);
      float vapor=terrain(st)+.13*sampleField(st*12.)-.135;
      float edge=abs(h-.45);
      float density=smoothstep(.01,.24,vapor-.92*edge*edge)*smoothstep(.0,.16,h)*(1.-smoothstep(.7,1.,h));
      float opacity=1.-exp(-density*span/(units*2150.));
      float mu=dot(normalize(p),planetSun);
      float day=smoothstep(-.1,.14,mu);
      vec3 tone=mix(vec3(.52,.65,.79),vec3(1.,.99,.95),smoothstep(.05,.78,h));
      tone*=mix(vec3(.048,.08,.17),mix(vec3(1.15,.68,.41),vec3(1.),smoothstep(.0,.3,mu)),day);
      tone+=day*vec3(.28,.19,.12)*pow(max(0.,dot(d,sunlight)),8.);
      color+=transmission*opacity*tone;
      transmission*=1.-opacity;
      if(transmission<.02)break;
    }
    return mix(vec4(color,transmission),clearAir,smoothstep(38000.*units,170000.*units,start));
  }
  vec3 planetSurface(vec3 d,float t){
    vec3 localNormal=normalize(vec3(0.,radius+ground.y,0.)+d*t);
    vec3 n=basis*localNormal;
    vec2 uv=sphereUV(n);
    vec3 color=texture2D(albedo,uv).rgb;
    float light=dot(localNormal,planetSun);
    float grazing=clamp(1.+dot(d,localNormal),0.,1.);
    float daylight=smoothstep(-.15,.31,light);
    if(terra){
      // Break up the low-resolution albedo at oblique angles without
      // projecting an extra cloud texture into the sky.
      vec2 detail=(n.xy+n.z*vec2(.31,.76));
      float textureDetail=terrain(detail*320.)+.45*terrain(detail*1780.);
      color+=.24*textureDetail;
      // Broken high clouds above the denser weather layer. Anchor the
      // streaks in geographic space so they move with the ground track.
      if(ground.y>.012*radius){
        vec2 front=detail*102.+vec2(4.,-2.)*terrain(detail*43.);
        float vapor=terrain(front*vec2(1.6,4.5))+.44*textureDetail;
        float cover=smoothstep(.075,.39,vapor)*smoothstep(.012,.065,ground.y/radius);
        color=mix(color,vec3(.91,.96,1.),cover*.83);
      }
      color+=vec3(.06,.08,.095)*smoothstep(.18,.32,textureDetail);
      float glint=pow(max(0.,dot(reflect(d,localNormal),sunlight)),90.);
      color+=vec3(.55,.47,.28)*glint*smoothstep(.05,.25,color.b-color.r);
    }else{
      color*=.92+.32*sampleField(uv*3700.);
    }
    return shadePlanet(color,uv,light,grazing,air,terra,surfaceSun(localNormal,planetSun));
  }
  // Screen-space response around the apparent angular radius of Sol.
  vec3 sunDisc(vec3 d){
    float radius=max(.0001,solarRadius);
    float r=length(d-sunlight);
    radius=2.*sin(radius*.5);
    float edge=max(.00018,fwidth(r));
    float disc=1.-smoothstep(radius-edge,radius+edge,r);
    float spread=radius/max(radius,r);
    float extinction=exp(-max(0.,sunlight.y)*6.)*air*(1.-vacuum);
    vec3 tone=mix(vec3(1.,.90,.72),vec3(1.,.47,.13),extinction);
    float halo=1.6*pow(spread,1.75)+.18*spread+.23*exp(-r*8.)*(1.-vacuum);
    return (tone*halo+vec3(1.,.98,.91)*disc*2.)*solarVisible;
  }
  void main(){
    vec3 d=normalize(ray);
    float a=atan(d.x,-d.z), el=asin(clamp(d.y,-1.,1.));
    float u=.54+a*.795774715;
    // Shift the low cloud deck down with the approaching curved horizon.
    float localEl=el+dip*upperSky;
    float down=max(0.,-localEl);
    vec3 col=vec3(0.);
    float distanceToGround=el < -dip ? hit(d,max(.01,ground.y),radius) : 0.;
    float orbitalDetail=smoothstep(.003,.034,distanceToGround/radius);
    if(upperSky<1.){
      if(terra){
        // Use angular images only for sky. Below the limb sample the
        // surface in the same coordinates as the launch complex.
        float height=el+dip;
        float haze=.038+.025*ascent;
        if(height>-haze){
          float v=min(.77,.715-el*1.74);
          // Skip the painted tower. The gantry is a separate 3D model.
          vec3 east=sampleSky(coast,.453+abs(a+.042)*.99,v);
          vec3 west=sampleSky(coast,.253-abs(a+.05)*.7,v);
          // Keep the illustrated sky, excluding the baked-in moon.
          vec2 offset=vec2((.453+abs(a+.042)*.99-.733)*1.78,v-.204);
          east=mix(sampleSky(coast,.625+offset.x*.12,v),east,smoothstep(.075,.14,length(offset)));
          vec3 coastSky=mix(west,east,smoothstep(-.13,.025,a));
          vec3 high=mix(vec3(.44,.71,.94),vec3(.045,.23,.60),smoothstep(0.,.41,height));
          vec3 distant=panorama(clouds,u,.49-el*1.36);
          coastSky=mix(coastSky,distant,smoothstep(.335,.496,abs(a)));
          // Preserve warm skies at sunrise. In daylight use the cloud shapes
          // from the panorama without its baked sunset light.
          float noon=smoothstep(.08,.68,sunlight.y);
          float luma=dot(coastSky,vec3(.24,.65,.11));
          vec3 blue=mix(vec3(.79,.845,.89),vec3(.23,.41,.65),smoothstep(0.,.43,height));
          vec3 midday=mix(blue,vec3(.98,.98,.965),smoothstep(.56,.96,luma)*.76);
          coastSky=mix(mix(coastSky,vec3(luma),.22),midday,noon);
          col=mix(coastSky,high,ascent);
          col=mix(col,vec3(.023,.097,.245),smoothstep(.33,.8,el));
        }
        if(height<0.){
          vec3 surface=coastSurface(d,a,-height,distanceToGround);
          col=mix(col,surface,smoothstep(.0,haze,-height));
        }
      }else{
        float t=fract(u)*.8;
        float y=clamp(.393+localEl*1.37,.014,.986);
        vec3 left=texture2D(rock,(tile+vec2(.012+.976*t,y))*.5).rgb;
        vec3 right=texture2D(rock,(tile+vec2(min(.988,.012+.976*(t+.8)),y))*.5).rgb;
        col=mix(right,left,smoothstep(.01,.19,t));
        vec2 p=ground.xz+d.xz*ground.y/max(.001,-d.y);
        vec2 soil=vec2(mirror(p.x*.015),mirror(p.y*.014));
        vec3 floorColor=texture2D(rock,(tile+vec2(.03+.94*soil.x,.02+.21*soil.y))*.5).rgb;
        col=mix(col,floorColor,smoothstep(.15,.285,down));
        col=mix(col,tint,.105);
        col=mix(col,vec3(.009,.019,.065),smoothstep(.28,.61,el));
      }
    }
    float daylight=smoothstep(-.16,.18,sunlight.y);
    vec3 nightTint=vec3(.065,.11,.24);
    vec3 localLight=mix(nightTint,vec3(.98,.99,1.),daylight);
    col*=localLight;
    float dawn=exp(-abs(sunlight.y)*6.)*(1.-vacuum)*air;
    col+=vec3(1.,.34,.09)*dawn*.58*pow(max(0.,dot(d,sunlight)),6.);
    // Surface scenery gives way to clear air before the stars appear.
    // Use the visible globe's tangent for the only high-altitude horizon.
    if(upperSky>0.){
      float above=max(0.,el+dip);
      float haze=exp(-above*6.);
      vec3 day=mix(vec3(.028,.12,.34),vec3(.32,.68,.98),haze);
      vec3 night=vec3(.009,.018,.055);
      if(vacuum>0.){
        // A continuous three-dimensional dust band. Point stars are drawn
        // separately, so the poles of a panorama never stretch into streaks.
        vec3 v=inertial*d;
        float lat=dot(v,normalize(vec3(.41,-.29,.87)));
        float band=exp(-lat*lat*30.);
        float gas=terrain(v.xy*5.+v.z*vec2(3.,-6.));
        float dust=smoothstep(.03,.28,gas+.13)*exp(-abs(lat+gas*.21)*26.);
        night+=vec3(.073,.081,.14)*band*(.6+gas)*(1.-dust*.9);
        night+=vec3(.046,.023,.016)*band*max(0.,.5-gas);
      }
      vec3 sky=mix(day*localLight,night,max(vacuum,1.-air));
      vec3 atLimb=normalize(vec3(0.,radius+ground.y,0.)+d*sqrt(ground.y*(2.*radius+ground.y)));
      float sunward=dot(atLimb,sunlight);
      vec3 glow=vec3(.14,.46,.91)*(.035+.97*smoothstep(-.14,.32,sunward))+vec3(1.,.35,.09)*exp(-abs(sunward)*12.);
      sky+=air*glow*exp(-above*(36.+90.*smoothstep(.6,1.55,dip)));
      col=mix(col,sky,upperSky);
    }
    if(distanceToGround>0.){
      float visibility=smoothstep(0.,.04,-el-dip);
      float detail=mix(orbitalDetail*visibility,1.,upperSky)*smoothstep(0.,.003,-el-dip);
      if(detail>.001)col=mix(col,planetSurface(d,distanceToGround),detail);
    }
    vec3 flare=sunDisc(d);
    if(terra && ascent>0.){
      vec4 weather=cloudLayer(d,distanceToGround);
      col=mix(col,weather.rgb+col*weather.a,ascent);
      flare*=mix(1.,weather.a,ascent);
    }
    if(star){
      // During heliocentric flight Sol itself occupies the nadir.
      col=vec3(.008,.014,.04)+flare;
    }else if(el>=-dip)col+=flare;
    gl_FragColor=vec4(col,1.);
  }`,
    }),
  )
  mesh.frustumCulled = false
  mesh.renderOrder = -1000

  let id: number
  function update(s: RenderState, camera: T.PerspectiveCamera, alt: number, layers: Layers, deck: T.Vector3) {
    const body = s.f?.b ?? s.bodies[s.site]
    if (id !== body.id || (id === 2 && images.terra.naturalWidth && u.albedo.value?.image !== images.terra)) {
      id = body.id
      u.terra.value = id === 2
      u.star.value = id === 0
      u.albedo.value?.dispose()
      const map = new T.CanvasTexture(
        id === 2 && images.terra.naturalWidth ? images.terra : globe(body, 512, true),
      )
      map.wrapS = T.RepeatWrapping
      map.anisotropy = 4
      u.albedo.value = map
      const k = terrainTile(id)
      u.tile.value.set(k % 2, 1 - Math.floor(k / 2))
      u.tint.value.set(body.colors[1]).convertLinearToSRGB()
    }
    mesh.visible = s.view !== 'build'
    u.recovery.value = !!s.f && afloat(s.f)
    u.eye.value.set(camera.position.x, camera.position.z)
    u.ground.value.copy(camera.position).sub(deck)
    u.ground.value.y = layers.distanceFromSurface
    u.inertial.value.copy(layers.basis)
    u.basis.value.copy(layers.basis)
    u.basis.value.premultiply(geographicMatrix(body, mapTime(s)))
    u.sunlight.value.copy(layers.ray)
    u.solarRadius.value = layers.light.radius
    u.solarVisible.value = layers.light.visibility
    u.planetSun.value.copy(layers.primaryLight).applyMatrix3(layers.basis.clone().transpose())
    setShadow(u, s.bodies, body, layers.points, layers.primaryLight, layers.basis)
    u.clock.value = s.f?.t || 0
    const a = clamp((alt - 30) / 480)
    u.units.value = layers.scale
    u.ascent.value = a * a * (3 - 2 * a)
    u.upperSky.value = layers.upper
    u.vacuum.value = layers.stars
    u.dip.value = layers.dip
    u.radius.value = body.R * layers.scale
    u.air.value = body.H ? 1 : 0
  }
  return { mesh, update }
}
