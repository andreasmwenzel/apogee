// The destination is local to this tab. Authorization happens again in Convex.
export function visitSystem(system: string) {
  sessionStorage.setItem('apogee-visit', system)
  location.assign('/visit')
}
