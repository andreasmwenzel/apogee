import type { Page } from 'playwright'
import type { Session } from '../../src/flight/session.ts'

// Start a scenario at a known point through the normal save and restore UI.
export async function loadFlight(page: Page, session: Session) {
  await page.evaluate((checkpoint) => {
    localStorage.setItem('apogee-flight-v1', JSON.stringify({ name: 'Test flight', checkpoint }))
    const click = (action: string) => {
      const button = document.querySelector('[data-do="' + action + '"]')
      if (!(button instanceof HTMLButtonElement) || button.disabled)
        throw Error(action + ' unavailable ' + document.body.innerText)
      button.click()
    }
    click('program')
    click('loadFlight')
    if (document.querySelector('[data-do=restoreFlight]')) click('restoreFlight')
    click('pause')
  }, session.snapshot())
}
