import * as T from 'three'
import { random } from './worlds.ts'

// Project the exhaust axis into the camera plane. As the camera moves
// behind the bell, the long jet foreshortens to a glowing circular core.
export function exhaust(radius: number) {
  const uniforms = {
    radius: { value: radius },
    clock: { value: 0 },
    power: { value: 0 },
    expansion: { value: 0 },
  }
  const jet = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      blending: T.AdditiveBlending,
      uniforms,
      vertexShader: `
        uniform float radius, power, expansion;
        varying vec2 p;
        varying float reach;
        void main(){
          vec3 nozzle=modelViewMatrix[3].xyz;
          vec3 axis=-modelViewMatrix[1].xyz;
          vec3 view=normalize(nozzle);
          vec3 lateral=cross(axis,view);
          float sine=length(lateral);
          vec3 side=sine>.0001 ? lateral/sine : vec3(1.,0.,0.);
          vec3 along=cross(view,side);
          float extent=(15.+5.*expansion)*sqrt(power);
          reach=extent*sine;
          p=vec2(4.5*position.x,mix(-2.,reach+3.,uv.y));
          // Keep the exit on the bell. A long plume can extend past the eye
          // at close range, so limit depth and flatten it for axial views.
          float depth=max(-.45*length(nozzle),radius*dot(axis,view)*extent);
          float offset=depth*smoothstep(.25,3.,reach)*p.y/(reach+3.);
          vec3 v=nozzle+radius*(side*p.x+along*p.y)+view*offset;
          gl_Position=projectionMatrix*vec4(v,1.);
        }`,
      fragmentShader: `
        uniform float clock, power, expansion;
        varying vec2 p;
        varying float reach;
        void main(){
          float profile=smoothstep(.1,2.5,reach);
          float t=clamp(p.y/max(.01,reach),0.,1.)*profile;
          float drift=16.*t-clock;
          float eddy=sin(drift*3.+p.x*3.)*.06+sin(drift*7.-p.x*9.)*.04;
          float r=length(vec2(p.x+eddy*t,p.y-reach*t));
          float cell=.5+.5*cos(33.*t+.22*sin(drift*2.));
          float width=.88+(.12*cell+eddy)*(1.-expansion)+t*(2.2*expansion-.42);
          float d=r/width;
          float fringe=sin(29.*d+drift*3.)*sin(8.*p.x-drift);
          float gas=(1.-smoothstep(.03,1.,t))*(1.+t*(eddy+fringe*.12));
          // Dense core, pressure bands and a translucent expanding envelope.
          float core=exp(-d*d*5.)*(1.-t);
          float shock=pow(cell,4.)*(1.-expansion)*exp(-d*d*2.5);
          float veil=exp(-d*d*1.85)*(1.+.18*fringe*t);
          vec3 tint=mix(vec3(1.,.41,.085),vec3(.23,.48,1.),expansion);
          vec3 color=tint*(.66*veil+.17*exp(-d*d*.65));
          color+=vec3(1.,.92,.82)*(core*1.04+shock*.38);
          color*=gas*(1.-smoothstep(3.8,4.5,abs(p.x)));
          float base=length(p);
          color+=tint*.24*exp(-base*base*1.35);
          gl_FragColor=vec4(color,sqrt(power)*smoothstep(-1.95,-.55,p.y));
        }`,
    }),
  )
  jet.material.forceSinglePass = true
  jet.frustumCulled = false
  jet.renderOrder = 2
  return Object.assign(jet, { uniforms })
}

// Each seed emits on its own schedule. The first pressure front moves
// out across the pad before the steam lifts, cools and disperses.
export function padSteam() {
  const rng = random(814)
  const seeds = Array.from({ length: 112 }, () => [rng(), rng() * Math.PI * 2, rng()])
  // The CPU wraps the cycle phase in doubles. A raw mission clock in a float32
  // uniform stops resolving frame steps after a ship has sat for a few days.
  const uniforms = {
    phase: { value: 0 },
    rise: { value: 0 },
    size: { value: 1 },
    opacity: { value: 1 },
    day: { value: 1 },
  }
  const steam = new T.Points(
    new T.BufferGeometry().setAttribute('position', new T.Float32BufferAttribute(seeds.flat(), 3)),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: `
        uniform float phase,rise,size;
        varying float age, seed;
        varying vec2 turn;
        void main(){
          seed=position.z;
          age=fract(position.x+phase);
          float a=position.y;
          turn=vec2(cos(a),sin(a));
          float radius=age*(19.+seed*13.);
          vec3 center=vec3(cos(a)*radius,age*age*(3.+seed*9.),sin(a)*radius);
          vec4 v=modelViewMatrix*vec4(center,1.);
          gl_PointSize=size*(.82+age*(2.8+seed*3.))/max(.1,-v.z);
          gl_Position=projectionMatrix*v;
          if(age>rise)gl_Position=vec4(2.,2.,2.,1.);
        }`,
      fragmentShader: `
        varying float age,seed;
        varying vec2 turn;
        uniform float opacity,day;
        void main(){
          vec2 p=gl_PointCoord*2.-1.;
          vec2 q=mat2(turn.x,turn.y,-turn.y,turn.x)*p*7.+seed*42.+age*vec2(3.,5.);
          float billow=.16*sin(q.x)*cos(q.y)+.09*sin(q.y*1.8+q.x)*cos(q.x*2.5);
          float r=length(p)+billow+.045*cos(q.x*4.)*sin(q.y*5.);
          float density=(1.-smoothstep(.36,1.,r))*(1.-smoothstep(.32,1.,age));
          vec3 shade=mix(vec3(.36,.39,.44),vec3(1.,.96,.89),clamp(.58-.45*p.y+.4*(seed-.5)-.65*billow,0.,1.));
          vec3 cloud=shade*mix(.26,1.,day);
          vec3 flame=mix(vec3(1.,.91,.54),vec3(1.,.34,.055),smoothstep(.01,.16,age));
          gl_FragColor=vec4(mix(flame,cloud,smoothstep(.045,.26,age)),density*.8*opacity);
        }`,
    }),
  )
  steam.frustumCulled = false
  return Object.assign(steam, { uniforms })
}
