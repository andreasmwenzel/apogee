import { bells, bellWidth, type EngineModel } from './families.ts'
import * as T from 'three'

// A meridian runs from the recessed throat out to the lip, then back up
// the outside of the skirt. No triangles span the opening at the exit.
function revolve(profile: number[][], radius: number, height: number, segments: number) {
  const points = profile.map(([r, y]) => new T.Vector2(r * radius, y * height))
  const mesh = new T.LatheGeometry(points, segments)
  const palette = profile.map(([, , hex]) => new T.Color(hex))
  const colors = new T.BufferAttribute(new Float32Array(mesh.attributes.position.count * 3), 3)
  for (let i = 0; i < colors.count; i++) {
    const c = palette[i % points.length]
    colors.setXYZ(i, c.r, c.g, c.b)
  }
  mesh.setAttribute('color', colors)
  return mesh
}

// Small attitude thrusters face local +Y. Their closed end is inside the block.
export function thrusterGeometry() {
  return revolve(
    [
      [0.073, 0, 0x344055],
      [0.105, 0.11, 0x4b5771],
      [0.134, 0.16, 0x263142],
      [0.134, 0.18, 0xa7b3c6],
      [0.115, 0.18, 0xdde4e7],
      [0.109, 0.165, 0x432d28],
      [0.05, 0.05, 0x0d1018],
      [0, 0.05, 0x070a10],
    ],
    1,
    1,
    24,
  )
}

export function bellCenters(count: number, scale = 1) {
  const spread = count === 1 ? 0 : 0.65 * scale
  return Array.from({ length: count }, (_, i) => {
    const angle = (2 * Math.PI * i) / count
    return { x: Math.sin(angle) * spread, z: Math.cos(angle) * spread }
  })
}

export function bellGeometry(radius: number, height: number, model: EngineModel) {
  const segments = radius > 0.6 ? 96 : 64
  const { throat, bands } = bells[model]
  // A shallower flare at the exit flows into a rounded shoulder at the neck.
  const width = (t: number) => bellWidth(model, t)
  const liner = [
    [0, 0.96, 0x03050a],
    [throat, 0.96, 0x050810],
    [throat, 0.82, 0x0c0d12],
    [throat - 0.018, 0.76, 0x261c1a],
    [throat - 0.012, 0.72, 0x754233],
  ]
  const inside = [
    0x888685, 0x715c50, 0x654a3d, 0x543932, 0x422f2b, 0x372828, 0x2a2021, 0x21191a, 0x181315, 0x191414,
    0x301f1b,
  ]
  for (let i = 10; i >= 0; i--) liner.push([width(i / 10), 0.018 + (0.66 * i) / 10, inside[i]])

  const shell = [
    [0.953, 0.018, 0x605852],
    [0.96, 0.004, 0xc3b6a4],
    [0.975, 0, 0xeaf1f8],
    [1.004, 0, 0x9baabb],
    [1.014, 0.012, 0xe8eff5],
    [1.014, 0.044, 0x7c8b9a],
    [1.006, 0.052, 0xc7d5e3],
    [0.985, 0.055, 0x364057],
  ]
  const jacket = new T.Color(bells[model].jacket).getHex()
  for (let i = 1; i <= 10; i++) {
    const t = i / 10
    const r = width(t) + 0.043
    const y = 0.018 + 0.66 * t
    if (bands.includes(i)) {
      shell.push(
        [r + 0.032, y - 0.018, 0x313b4b],
        [r + 0.052, y - 0.012, 0xd8e1eb],
        [r + 0.027, y + 0.012, 0x9ba8b7],
        [r - 0.009, y + 0.017, 0x233047],
      )
    } else shell.push([r, y, jacket])
  }
  shell.push(
    [throat + 0.045, 0.705, 0x313b4b],
    [0.405, 0.713, 0xa6592b],
    [0.405, 0.753, 0xf3a663],
    [0.37, 0.764, 0x793720],
    [0.37, 0.816, 0x343c4b],
    [0.48, 0.823, 0x99aabb],
    [0.48, 0.874, 0x526074],
    [0.43, 0.895, 0x1c2433],
    [0.54, 1.008, 0x38475f],
  )
  return { liner: revolve(liner, radius, height, segments), shell: revolve(shell, radius, height, segments) }
}

// Mipmapped channels keep the liner readable close up and smooth at flight distance.
function channelPattern() {
  const width = 1024,
    height = 64
  const pixels = new Uint8Array(width * height * 4)
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const groove = x % 64 === 0 ? 0.54 : x % 8 === 0 ? 0.78 : 1
      const grain = 0.91 + 0.055 * Math.cos(x * 1.76) + 0.03 * Math.sin(y * 2.46)
      const value = Math.round(255 * grain * groove)
      pixels.set([value, value, value, 255], 4 * (x + y * width))
    }
  return new T.DataTexture(pixels, width, height)
}
let pattern: T.DataTexture | undefined
export function linerMaterial() {
  pattern ??= channelPattern()
  const map = pattern.clone()
  map.wrapS = T.RepeatWrapping
  map.generateMipmaps = true
  map.minFilter = T.LinearMipmapLinearFilter
  map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return new T.MeshPhongMaterial({ map, vertexColors: true, specular: 0x080707, shininess: 16 })
}
