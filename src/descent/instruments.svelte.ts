// Only display values are reactive. The simulation owns its mutable flight.
export function instruments() {
  const display = $state({
    values: { x: '', y: '', vx: '', vy: '', fuel: '' },
    safe: { x: false, y: undefined, vx: false, vy: false, fuel: false },
    pressed: { left: false, right: false, brake: false },
    steer: '',
    brake: false,
    paused: false,
    done: false,
    instructions: '',
    urgent: false,
    status: '',
    headline: '',
    help: '',
  })
  return display
}
