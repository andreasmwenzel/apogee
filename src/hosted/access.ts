type Pilot = { role: 'admin' | 'player' } | null | undefined

export function isAdmin(pilot: Pilot) {
  return pilot?.role === 'admin'
}

// Check the system owner's role even when a guest starts the server.
export function allowsSystemMode(owner: Pilot, system: { mode: string; developerMode?: boolean }) {
  return !system.developerMode || (system.mode === 'sandbox' && isAdmin(owner))
}
