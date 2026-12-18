// One top bar serves every game view. These rules decide which buttons it shows so the
// order never changes: views, then tools, then people, then the menu on the far right.

export type GameView = 'pad' | 'build' | 'map'

export type TopBarContext = {
  view: GameView
  flying: boolean
  // A shared room flies the host's ships, so the local fleet and program are unavailable.
  shared: boolean
  // A hosted pilot has a pilot menu. A local game shows Settings in its place.
  signedIn: boolean
  // Flights recorded in the tracking station.
  tracked: number
}

export type TopBar = {
  views: GameView[]
  tools: ('tracking' | 'program')[]
  menu: 'pilot' | 'settings'
}

export function topBar({ view, flying, shared, signedIn, tracked }: TopBarContext): TopBar {
  const views: GameView[] = []
  if (view !== 'pad') views.push('pad')
  // A flight in progress cannot return to the workshop.
  if (view !== 'build' && !flying) views.push('build')
  if (view !== 'map') views.push('map')
  const tools: TopBar['tools'] = []
  // Offer the tracking station once there is a flight to track.
  if (!shared && (flying || tracked > 0)) tools.push('tracking')
  // Mission control also holds the flight checkpoint, so flight keeps it.
  if (!shared) tools.push('program')
  return { views, tools, menu: signedIn ? 'pilot' : 'settings' }
}
