// Count submitted WebGL work across all passes, including shadows. Run after npm run build.
import { pathToFileURL } from 'node:url'
import assert from 'node:assert/strict'
import { launchChrome, collectErrors } from '../browser-helpers.ts'
import { referenceStack } from '../vehicle.ts'

const browser = await launchChrome('webgl')
try {
  const page = await browser.newPage({ viewport: { width: 1366, height: 800 }, offline: true })
  const errors = collectErrors(page, 'page')
  await page.addInitScript(() => {
    let calls = 0,
      triangles = 0
    const gl = WebGL2RenderingContext.prototype
    function count(mode: number, vertices: number, copies = 1) {
      calls++
      if (mode === gl.TRIANGLES) triangles += (vertices / 3) * copies
    }
    // oxlint-disable-next-line typescript/unbound-method -- Each wrapper restores the live context with apply.
    const { drawArrays, drawElements, drawArraysInstanced, drawElementsInstanced } = gl
    gl.drawArrays = function (...args) {
      count(args[0], args[2])
      drawArrays.apply(this, args)
    }
    gl.drawElements = function (...args) {
      count(args[0], args[1])
      drawElements.apply(this, args)
    }
    gl.drawArraysInstanced = function (...args) {
      count(args[0], args[2], args[3])
      drawArraysInstanced.apply(this, args)
    }
    gl.drawElementsInstanced = function (...args) {
      count(args[0], args[1], args[4])
      drawElementsInstanced.apply(this, args)
    }
    function frame() {
      if (calls) {
        document.body.dataset.renderCost = JSON.stringify({ calls, triangles })
        calls = triangles = 0
      }
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  })
  await page.goto(pathToFileURL('dist/Apogee.html').href + '?mode=sandbox')
  await page.locator('.emptyBay').waitFor()
  async function sample(label: string, actions: string[]) {
    const counts = await page.evaluate(async (actions) => {
      if (actions.length) delete document.body.dataset.renderCost
      for (const action of actions) {
        const button = document.querySelector('#hud [data-do="' + action + '"]')
        if (!(button instanceof HTMLButtonElement) || button.disabled) throw Error(action)
        button.click()
      }
      for (let i = 0; i < 5; i++) await new Promise(requestAnimationFrame)
      return document.body.dataset.renderCost
    }, actions)
    assert.ok(counts)
    console.log(label, counts)
  }
  await sample('Empty VAB', [])
  await sample('Reference stack in VAB', referenceStack)
  await sample('Reference stack on pad', ['pad'])
  assert.equal(await page.locator('body').getAttribute('data-view'), 'pad')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
