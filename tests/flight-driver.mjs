// Install before navigation so reloads also run on the controlled clock.
// Strings click a visible data-do action (or a class selector) in the active
// dialog or page. Numbers advance that many 250 ms animation frames.
export async function installFlightDriver(page) {
  await page.addInitScript(() => {
    let q = [],
      now
    window.requestAnimationFrame = (fn) => q.push(fn)
    window.run = (...steps) => {
      for (const step of steps) {
        if (typeof step === 'number') {
          now ??= performance.now()
          for (let i = 0; i < step; i++) {
            now += 250
            const calls = q
            q = []
            calls.forEach((fn) => fn(now))
          }
        } else {
          const root = document.querySelector('dialog[open]') || document
          const btn = [
            ...root.querySelectorAll(step.startsWith('.') ? step : '[data-do="' + step + '"]'),
          ].find((b) => b.getClientRects().length)
          if (!btn || btn.disabled) throw Error(step + ' unavailable ' + document.body.innerText.slice(-500))
          btn.click()
        }
      }
    }
  })
  return (...steps) => page.evaluate((args) => window.run(...args), steps)
}
