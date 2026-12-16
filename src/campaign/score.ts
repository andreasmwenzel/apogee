// A slow harmonic bed under the flight deck, with a higher pulse as a
// route comes together. All times are on the audio clock.
export function score() {
  const ctx = new AudioContext()
  const bus = ctx.createGain()
  bus.gain.value = 0
  bus.connect(ctx.destination)
  const echo = ctx.createDelay()
  echo.delayTime.value = 0.43
  const feedback = ctx.createGain()
  feedback.gain.value = 0.29
  bus.connect(echo).connect(feedback).connect(echo)
  feedback.connect(ctx.destination)

  function note(
    n: number,
    at: number,
    sustain: number,
    volume: number,
    attack = 0.01,
    output: AudioNode = bus,
  ) {
    const hz = 440 * 2 ** ((n - 69) / 12)
    const osc = ctx.createOscillator(),
      gain = ctx.createGain()
    osc.frequency.value = hz
    osc.frequency.linearRampToValueAtTime(hz * 1.002, at + sustain)
    gain.gain.setValueAtTime(0, at)
    gain.gain.linearRampToValueAtTime(volume, at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + sustain)
    osc.connect(gain).connect(output)
    osc.start(at)
    osc.stop(at + sustain)
  }
  const chords = [
    [38, 45, 53, 60, 64],
    [34, 41, 53, 57, 62],
    [41, 48, 55, 60, 64],
    [36, 43, 52, 55, 62],
  ]
  let bar = 0,
    next = 0,
    playing = false
  function schedule() {
    if (!playing || ctx.state !== 'running' || next > ctx.currentTime + 0.3) return
    next = Math.max(next, ctx.currentTime + 0.03)
    const chord = chords[bar++ % chords.length]
    chord.forEach((n, i) => {
      note(n, next, 12, i < 2 ? 0.058 : 0.024, 1.65)
      note(n + 0.08, next, 9, 0.012, 2.3)
    })
    for (let i = 0; i < 8; i++)
      note(chord[[2, 4, 3, 4, 1, 2, 3, 4][i]] + 12, next + i * 0.86, 2.4, i % 3 ? 0.011 : 0.021, 0.05)
    next += 6.88
  }
  setInterval(schedule, 250)
  return {
    active(on: boolean) {
      if (on && ctx.state === 'suspended') {
        ctx.resume().catch((error: unknown) => console.warn('Expedition music could not resume', error))
      }
      playing = on
      bus.gain.setTargetAtTime(on ? 0.72 : 0, ctx.currentTime, 0.12)
      schedule()
    },
    play(event: 'start' | 'success' | 'failure' | 'select') {
      const notes = { start: [50, 57, 62], success: [50, 57, 62, 65, 76], failure: [45, 40], select: [74] }[
        event
      ]
      notes.forEach((n, i) =>
        note(n, ctx.currentTime + i * 0.13, event === 'select' ? 0.11 : 1.7, 0.035, 0.008, ctx.destination),
      )
    },
  }
}
