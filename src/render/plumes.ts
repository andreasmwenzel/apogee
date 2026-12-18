import * as T from 'three'
import { random } from '../world/geology.ts'
import { capacity, trailHistory, type TrailState } from './trails.ts'
import type { Measurement } from '../flight/sim.ts'

// Bake seamless turbulence once. Mipmaps average away the small wisps
// before a distant wake shrinks to a few pixels.
function turbulence() {
  const rng = random(7128)
  const field = new Float32Array(128 * 128)
  for (let scale = 32; scale >= 1; scale /= 2) {
    const n = 128 / scale
    const grid = Float32Array.from({ length: n * n }, rng)
    const at = (x: number, y: number) => grid[(x % n) + (y % n) * n]
    for (let i = 0; i < field.length; i++) {
      const u = (i % 128) / scale,
        v = Math.floor(i / 128) / scale
      const x = Math.floor(u),
        y = Math.floor(v)
      const a = T.MathUtils.smoothstep(u - x, 0, 1),
        b = T.MathUtils.smoothstep(v - y, 0, 1)
      const top = T.MathUtils.lerp(at(x, y), at(x + 1, y), a)
      const bottom = T.MathUtils.lerp(at(x, y + 1), at(x + 1, y + 1), a)
      field[i] += (T.MathUtils.lerp(top, bottom, b) - 0.5) * Math.sqrt(scale)
    }
  }
  const texture = new T.DataTexture(
    Uint8ClampedArray.from(field, (v) => 128 + v * 30),
    128,
    128,
    T.RedFormat,
  )
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.needsUpdate = true
  return texture
}

export function plumeLayer(scene: T.Scene) {
  const history = trailHistory()
  const geometry = new T.BufferGeometry()
  const attribute = () =>
    new T.BufferAttribute(new Float32Array(8 * capacity * 3), 3).setUsage(T.DynamicDrawUsage)
  const position = attribute(),
    puff = attribute()
  geometry.setAttribute('position', position)
  geometry.setAttribute('puff', puff)
  const uniforms = { billows: { value: turbulence() }, pixels: { value: 0 }, day: { value: 0 } }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms,
    vertexShader: `
    attribute vec3 puff;
    uniform float pixels;
    varying vec3 v;
    void main(){
      vec4 eye=modelViewMatrix*vec4(position,1.);
      gl_Position=projectionMatrix*eye;
      gl_PointSize=clamp(puff.x*pixels/max(.01,-eye.z),1.,180.);
      v=vec3(puff.y,fract(puff.z*vec2(.27,.11)));
    }`,
    fragmentShader: `
    varying vec3 v;
    uniform float day;
    uniform sampler2D billows;
    void main(){
      vec2 p=gl_PointCoord*2.-1.;
      float r=dot(p,p);
      float eddy=texture2D(billows,v.yz+p*.42).r-.5;
      float a=1.-smoothstep(.0,1.,r+.86*eddy*(1.-r));
      vec3 shade=mix(vec3(.029,.054,.103),vec3(.32,.41,.55),day);
      vec3 sun=mix(vec3(.15,.22,.34),vec3(1.28,1.19,1.03),day);
      float light=clamp(.67-.64*p.x-.36*p.y+.81*eddy,0.,1.);
      gl_FragColor=vec4(mix(shade,sun,light),a*v.x);
      #include <colorspace_fragment>
    }`,
  })
  const cloud = new T.Points(geometry, material)
  cloud.frustumCulled = false
  cloud.renderOrder = 1
  scene.add(cloud)
  return (
    s: TrailState,
    m: Measurement | undefined,
    height: number,
    pixels: number,
    day: number,
    turn = 0,
  ) => {
    let n = 0
    history(
      s,
      m,
      height,
      (x, y, z, size, alpha, seed) => {
        position.setXYZ(n, x, y, z)
        puff.setXYZ(n++, size, alpha, seed)
      },
      turn,
    )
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
