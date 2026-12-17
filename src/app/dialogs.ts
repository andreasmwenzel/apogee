import type { Host } from './controllers.ts'
import { required } from '../required.ts'
import { impactAdvice } from '../flight/coach.ts'
import { surfaceMotion } from '../flight/rotation.ts'
import { measure } from '../flight/sim.ts'
import { savedFlight } from '../progress/program.ts'
import { displayState } from '../ui/surface.svelte.ts'
import type { PilotChange } from '../hosted/api.ts'
import PilotPreferences from '../ui/kit/PilotPreferences.svelte'
import LeaveSystem from '../ui/dialogs/LeaveSystem.svelte'
import Program from '../ui/dialogs/Program.svelte'
import Settings from '../ui/dialogs/Settings.svelte'
import Guide from '../ui/dialogs/Guide.svelte'
import Report from '../ui/dialogs/Report.svelte'
import { dialog, modal } from './markup.ts'

export function createDialogs({ s, vessels }: Host<'s' | 'vessels'>) {
  const showProgram = dialog(Program, 'program')
  const showSettings = dialog(Settings, 'settings')
  const showGuide = dialog(Guide)
  const showReport = dialog(Report, 'end')
  function program() {
    showProgram('Mission control', {
      s: displayState(s),
      count: vessels.entries.length,
      checkpoint: savedFlight(s.system),
    })
    modal.scrollTop = 0
  }
  function settings() {
    showSettings('Simulation settings', { s: displayState(s) })
  }
  function guide() {
    showGuide('Flight guide', { s: displayState(s) })
  }
  function finish() {
    const f = required(s.f)
    const speed = surfaceMotion(f, measure(f)).v
    if (!f.end) return
    const advice: Record<string, string> = {
      Impact:
        impactAdvice(f) ??
        (f.peak < 500
          ? 'Check liftoff thrust and keep the engines running until you have clearance.'
          : f.achieved
            ? 'Slow down relative to the ground. Check recovery gear before descent.'
            : 'Raise the low point above the atmosphere. Burn along your velocity near apoapsis.'),
      'Thermal failure': 'Try a shallower entry. Reduce speed before reaching dense air.',
      'Structural failure':
        f.q > 100000
          ? 'Throttle down in dense air and keep the nose aligned with the airflow.'
          : 'Reduce throttle as the tanks empty to limit acceleration.',
      'Landing gear failure':
        'Land upright and reduce vertical speed and sideways drift. A heavy lander can bottom out the suspension.',
      'Soft landing': 'Deploy landing gear for a controlled touchdown.',
      'Lost in atmosphere': 'Raise periapsis before the next close approach.',
    }
    showReport(f.end, { s: displayState(s), speed, advice: advice[f.end] })
  }
  const showPilot = dialog(PilotPreferences, 'pilot')
  function pilotAccount(save: (change: PilotChange) => Promise<boolean>) {
    if (!s.system) return
    showPilot('Account & preferences', { displayName: s.system.pilot, theme: s.system.theme, save })
  }
  function leaveSystem() {
    if (!s.system) return
    dialog(LeaveSystem)('Leave ' + s.system.name + '?', {})
  }
  return { program, settings, guide, finish, leaveSystem, pilotAccount }
}
