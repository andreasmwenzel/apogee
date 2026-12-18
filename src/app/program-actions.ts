import type { Host, Navigation, Vessels } from './controllers.ts'

import { unlock } from '../progress/career.ts'
import { savedFlight, storeFlight, tier, unlocked } from '../progress/program.ts'
import Confirm from '../ui/dialogs/Confirm.svelte'
import { modal, dialog } from './markup.ts'

export function createProgramActions({
  s,
  runtime,
  save,
  send,
  notify,
  render,
  action,
  newSession,
  boardFlight,
  loadWorkshop,
  program,
  resetCamera,
}: Host<
  | 's'
  | 'runtime'
  | 'save'
  | 'send'
  | 'notify'
  | 'render'
  | 'action'
  | 'newSession'
  | 'loadWorkshop'
  | 'program'
> &
  Pick<Navigation, 'resetCamera'> &
  Pick<Vessels, 'boardFlight'>) {
  function switchMode(career: boolean) {
    if (s.system || s.f) return
    save()
    s.career = career
    Object.assign(s, loadWorkshop(career), { past: [], future: [], search: '', category: 'pod' })
    s.view = s.workshopView
    resetCamera()
    s.selected = s.site
    newSession()
    save()
    render()
    program()
  }
  function restoreFlight() {
    const data = savedFlight(s.system)
    if (!data) return
    const { checkpoint, name } = data
    if (!unlocked(checkpoint.flight.config, tier(s)))
      return notify('Switch to Sandbox at the pad to load this craft.')
    boardFlight(checkpoint, name)
  }
  return {
    program,
    career: () => switchMode(true),
    sandbox: () => switchMode(false),
    saveFlight() {
      if (!storeFlight(runtime.session, s.name, s.system))
        return notify('Unable to store flight in this browser')
      program()
    },
    restoreFlight,
    loadFlight() {
      if (!s.f) return restoreFlight()
      dialog(Confirm)('Replace current flight?', {
        message: 'Unsaved progress on this flight will be lost.',
        action: 'restoreFlight',
        label: 'Load flight',
        text: 'Load checkpoint',
      })
    },
    unlock() {
      if (!s.career || !unlock(s.lab)) return
      save()
      render()
      program()
      runtime.sound?.cue('docked')
    },
    fieldTrip() {
      if (s.f) return
      modal.close()
      if (s.view !== 'pad') resetCamera()
      s.view = 'pad'
      // Start the survey clock at the current system time.
      newSession()
      send('fieldTrip', { config: s.config })
      render()
    },
    endSurvey() {
      if (s.f?.fieldTrip) action('restart')
    },
    researchAfterFlight() {
      action('restart')
      program()
    },
  }
}
