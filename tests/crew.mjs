import { returnFlight } from './vehicle.mjs'
import { design, install, parts } from '../src/vehicle/parts.js'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
const browser = await chromium.launch({ channel: 'chrome', args: ['--disable-webgl'] })
try {
  const page = await browser.newPage()
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.addInitScript(() => {
    let now = 0,
      id = 0
    const frames = new Map()
    performance.now = () => now
    window.requestAnimationFrame = (fn) => {
      frames.set(++id, fn)
      return id
    }
    window.cancelAnimationFrame = (id) => frames.delete(id)
    window.fly = (ms, keys = '') => {
      for (const code of keys.split(' ').filter(Boolean)) {
        const key = code.slice(1)
        document.body.dispatchEvent(
          new KeyboardEvent(code[0] === '+' ? 'keydown' : 'keyup', {
            key: key === 'Space' ? ' ' : key.slice(-1).toLowerCase(),
            code: key,
            bubbles: true,
            cancelable: true,
          }),
        )
      }
      while (ms > 0) {
        now += Math.min(100, ms)
        ms -= 100
        const batch = [...frames.values()]
        frames.clear()
        for (const fn of batch) fn(now)
      }
    }
  })
  for (const leg of [1, 2]) {
    await page.addInitScript(
      (c) => localStorage.setItem('apogee-v1', JSON.stringify({ config: c, name: 'Academy' })),
      install(install(design(), parts.chute[0]), parts.separator[0]),
    )
    await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=campaign')
    const text = await page.evaluate((leg) => {
      document.querySelector('[data-chapter="' + leg + '"]').click()
      document.querySelector('[data-play]').click()
      fly(100)
      if (leg === 1) {
        fly(615, '+KeyD +KeyW')
        fly(925, '-KeyW')
        fly(6060, '-KeyD')
        fly(750, '+KeyX')
        fly(14000, '-KeyX')
      } else {
        fly(4600, '+KeyD')
        fly(2700, '-KeyD')
        fly(17000, '+Space')
        fly(100, '-Space')
      }
      return document.body.innerText
    }, leg)
    assert.deepEqual(errors, [])
    assert.equal(await page.locator('[data-result="success"]').count(), 1, text)
    let outcome = await page.evaluate((leg) => {
      document.querySelector('.continueOrbit').click()
      fly(200)
      const act = (a) => {
        const b = document.querySelector('#hud [data-do="' + a + '"]')
        if (!b || b.disabled) throw Error(a + ' ' + document.body.innerText)
        b.click()
        fly(100)
      }
      if (leg === 1) {
        act('refuel')
        act('undock')
      } else {
        const walkTo = (action, keys) => {
          fly(100, keys)
          for (let i = 0; i < 40 && !document.querySelector('#hud [data-do="' + action + '"]'); i++) fly(100)
          fly(100, keys.replaceAll('+', '-'))
          act(action)
        }
        walkTo('sample', '+KeyD +KeyW')
        walkTo('eva', '+KeyA +KeyS')
        for (const key of ['settings', 'assist', 'close'])
          document.querySelector('[data-do="' + key + '"]').click()
        act('relaunch')
        act('warp')
        fly(8500)
        act('return')
      }
      return document.body.innerText
    }, leg)
    if (leg === 2) {
      await returnFlight(page)
      outcome = await page.evaluate(() => {
        fly(22000)
        document.querySelector('#hud [data-do=recover]').click()
        return document.body.innerText
      })
    }
    assert.match(outcome, leg === 1 ? /orbit/i : /Basalt delivered to Terra/i)
    assert.deepEqual(errors, [])
  }
  console.log('Station refuel, undock, surface survey and return and recovery passed')
} finally {
  await browser.close()
}
