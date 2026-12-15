// Assemble the reference vehicle through the real controls for flight tests.
export const referenceStack = [
  'category-pod',
  'fit-pod-scout',
  'category-tank',
  'fit-tank-t-64',
  'category-engine',
  'fit-engine-vector',
  'category-boost',
  'fit-boost-twin-18',
  'category-fins',
  'fit-fins-swept',
  'category-upper',
  'fit-upper-meridian',
  'category-separator',
  'fit-separator-inline-separator',
  'fit-separator-radial-separator',
]
export async function assemble(page) {
  await page.evaluate(
    (actions) => {
      for (const action of actions) {
        const b = document.querySelector('#hud [data-do="' + action + '"]')
        if (!b || b.disabled) throw Error('Cannot assemble ' + action)
        b.click()
      }
    },
    [...referenceStack, 'pad'],
  )
}

// Use the live flight instruments to time the last two stages. Guidance only
// sets the entry trajectory. The pilot flies separation and deployment.
export async function returnFlight(page, suborbital = false) {
  await page.evaluate((suborbital) => {
    const advance = () => (window.run ? window.run(1) : window.fly(250))
    const click = (a) => {
      const b = document.querySelector('#hud [data-do="' + a + '"]')
      if (!b || b.disabled) throw Error(a + ' unavailable ' + document.body.innerText)
      b.click()
    }
    const until = (cond) => {
      for (let i = 0; i < 320; i++) {
        if (cond()) return
        advance()
      }
      throw Error('Return timeout ' + document.body.innerText)
    }
    if (!suborbital) until(() => !document.querySelector('.controlMode'))
    if (document.querySelector('[data-do=entry], .unpowered')) throw Error('Unexpected automatic recovery')
    for (let i = 0; i < 5 && !document.querySelector('.unpowered'); i++) click('stage')
    if (!document.querySelector('.unpowered')) throw Error('Pod still attached')
  }, suborbital)
  await waitForChuteWindow(page)
  await page.evaluate(() => document.querySelector('[data-do=stage]').click())
}
export async function waitForChuteWindow(page) {
  await page.evaluate(() => {
    const warp = document.querySelector('#hud [data-do=warp]')
    for (let i = 0; i < 4 && !warp.textContent.includes('25×'); i++) warp.click()
    for (let i = 0; i < 320; i++) {
      const speed = document.querySelector('#speed')?.textContent.replaceAll(',', '')
      const alt = document.querySelector('#alt')?.textContent
      if (speed && parseFloat(speed) < 140 && (!alt.includes('km') || parseFloat(alt) < 2.5)) return
      if (window.run) window.run(1)
      else window.fly(250)
    }
    throw Error('Descent timeout ' + document.body.innerText)
  })
}
