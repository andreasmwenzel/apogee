// Only display values are reactive. The simulation owns its mutable flight.
export function instruments() {
  const display = $state({
    step: -1,
    paused: false,
    clock: 'T−03',
    alt: '',
    speed: '',
    apo: '',
    tank: '',
    fuel: '',
    fraction: 0,
    count: '',
    status: '',
    tip: '',
    action: '',
    x: 0,
    y: 0,
    history: '',
    trace: '',
    left: 0,
    width: 0,
    pitch: 0,
    low: '',
    middle: '',
    high: '',
  })
  return display
}
