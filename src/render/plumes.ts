import * as T from 'three'
import { capacity, trailHistory } from './trails.ts'
import type { RenderState } from './scene.ts'
import type { Measurement } from '../flight/sim.ts'

export function plumeLayer(scene: T.Scene) {
  const history = trailHistory()
  const geometry = new T.BufferGeometry()
  const attribute = () =>
    new T.BufferAttribute(new Float32Array(8 * capacity * 3), 3).setUsage(T.DynamicDrawUsage)
  const position = attribute(),
    puff = attribute()
  geometry.setAttribute('position', position)
  geometry.setAttribute('puff', puff)
  const uniforms = { pixels: { value: 0 }, day: { value: 0 } }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
    attribute vec3 puff;
    uniform float pixels;
    varying vec2 v;
    void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp(puff.x*pixels/max(.01,-eye.z),1.,240.);
      v=puff.yz;
    }`,
    fragmentShader: `
    varying vec2 v;
    uniform float day;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float r=dot(p,p);
      if(r>1.)discard;
      float eddy=sin(p.x*8.+v.y)*sin(p.y*7.-v.y)+.45*sin(p.x*15.+p.y*13.+v.y);
      float a=1.-smoothstep(.02,1.,r+.105*eddy);
      vec3 tint=mix(vec3(.069,.103,.16),vec3(.97,.93,.86),day);
      gl_FragColor=vec4(tint*(.85-.28*p.y+.11*eddy),a*v.x);
      #include <colorspace_fragment>
    }`,
  })
  const cloud = new T.Points(geometry, material)
  cloud.frustumCulled = false
  cloud.renderOrder = 1
  scene.add(cloud)
  return (s: RenderState, m: Measurement | undefined, height: number, pixels: number, day: number) => {
    let n = 0
    history(s, m, height, (x, y, z, size, alpha, seed) => {
      if (alpha < 0.004) return
      position.setXYZ(n, x, y, z)
      puff.setXYZ(n++, size, alpha, seed)
    })
    cloud.visible = n > 0
    if (!n) return
    uniforms.pixels.value = pixels
    uniforms.day.value = day
    geometry.setDrawRange(0, n)
    for (const attr of [position, puff]) {
      attr.clearUpdateRanges()
      attr.addUpdateRange(0, n * 3)
      attr.needsUpdate = true
    }
  }
}
