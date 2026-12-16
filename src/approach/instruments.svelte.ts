// Only display values are reactive. The simulation owns its mutable flight.
export function instruments() {
  const display = $state({
    mode: 'ready',
    title: '',
    color: '',
    detail: '',
    fuel: 0,
    distance: '',
    speed: '',
    speedColor: '',
    offset: '',
    offsetColor: '',
    time: '',
    firing: Array<string>(),
  })
  return display
}
