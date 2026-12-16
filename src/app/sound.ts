import type { Flight } from '../flight/sim.ts'
// Created on the first gesture. The engine and wind share stereo noise,
// with separate envelopes so the air is still audible after cutoff.
export function createSound() {
  const ctx = new AudioContext()
  const master = ctx.createGain()
  master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination)
  const noise = ctx.createBuffer(2, ctx.sampleRate * 4, ctx.sampleRate)
  for (let ch = 0; ch < noise.numberOfChannels; ch++) {
    const data = noise.getChannelData(ch)
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1
  }
  function layer(frequency: number, loop: boolean) {
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter(),
      amp = ctx.createGain()
    source.buffer = noise
    source.loop = loop
    filter.frequency.value = frequency
    amp.gain.value = 0
    source.connect(filter).connect(amp).connect(master)
    source.start()
    return { source, cutoff: filter.frequency, level: amp.gain }
  }
  const engine = layer(240, true),
    wind = layer(1250, true)

  function tone(hz: number, duration: number, level = 0.045, delay = 0, attack = 0.005, end = hz) {
    const start = ctx.currentTime + delay
    const osc = ctx.createOscillator(),
      amp = ctx.createGain()
    osc.frequency.setValueAtTime(hz, start)
    osc.frequency.exponentialRampToValueAtTime(end, start + duration)
    amp.gain.setValueAtTime(0, start)
    amp.gain.linearRampToValueAtTime(level, start + attack)
    amp.gain.exponentialRampToValueAtTime(0.0001, start + duration)
    osc.connect(amp).connect(master)
    osc.start(start)
    osc.stop(start + duration)
  }
  function burst(duration: number, level: number) {
    const hit = layer(2100, false),
      now = ctx.currentTime
    hit.cutoff.exponentialRampToValueAtTime(76, now + duration * 0.7)
    hit.level.setValueAtTime(level, now)
    hit.level.exponentialRampToValueAtTime(0.001, now + duration)
    hit.source.stop(now + duration)
    tone(115, duration, 0.19, 0, 0.01, 32)
  }
  function cue(type: string) {
    if (type === 'staged') burst(0.48, 0.42)
    if (type === 'launch' || type === 'liftoff') burst(1.2, 0.6)
    if (type === 'impact') burst(1.9, 0.9)
    if (type === 'countdown') tone(660, 0.23)
    if (['orbit', 'docked', 'landed', 'sample'].includes(type)) {
      const notes = type === 'orbit' ? [146.83, 220, 293.66, 369.99, 554.37, 659.26] : [220, 329.63, 440]
      notes.forEach((hz, i) => {
        tone(hz, 4, 0.048, i * 0.16, 0.22)
        tone(hz * 2.003, 2, 0.013, i * 0.16)
      })
    }
  }
  let lastPower = 0,
    lastAir = 0
  function mix(f: Flight | null) {
    const power = f && (f.thrust ?? 0) > 0 ? f.throttle : 0
    const air = Math.min(1, Math.sqrt((f?.q || 0) / 32000))
    const now = ctx.currentTime
    if (power !== lastPower) {
      if (power && !lastPower && f && f.t > 1) burst(0.35, 0.25)
      engine.level.setTargetAtTime(power * 0.78, now, 0.1)
      engine.cutoff.setTargetAtTime(95 + power * 275, now, 0.16)
      lastPower = power
    }
    if (air !== lastAir) {
      wind.level.setTargetAtTime(air * 0.17, now, 0.22)
      lastAir = air
    }
  }
  function enable(on: boolean) {
    if (on && ctx.state === 'suspended')
      ctx.resume().catch((error: unknown) => console.warn('Audio unavailable', error))
    master.gain.setTargetAtTime(on ? 1 : 0, ctx.currentTime, 0.015)
  }
  return { mix, cue, tone, enable }
}
