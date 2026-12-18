import type { Host } from './controllers.ts'
import { required } from '../required.ts'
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

export function createDialogs({ s, vessels }: Host<'s' | 'vessels'>, status?: () => string | undefined) {
  const showProgram = dialog(Program, 'program')
  const showSettings = dialog(Settings, 'settings')
  const showGuide = dialog(Guide)
  const showReport = dialog(Report, 'end')
  function program() {
    showProgram('Mission control', {
      s: displayState(s),
      count: vessels.entries.length,
      status: status?.(),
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
    showReport(f.end, { s: displayState(s), speed })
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
