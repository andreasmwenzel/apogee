import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { fourBoosters } from '../scripts/four-boosters.ts'
import { readBlueprint, writeBlueprint } from '../src/vehicle/blueprint.ts'
import { launchChrome, collectErrors } from './browser-helpers.ts'
import { profile } from './saved-profile.ts'

const browser = await launchChrome('canvas')
try {
  for (const mode of ['sandbox', 'career']) {
    const p = await browser.newPage({ viewport: { width: 1366, height: 800 }, offline: true })
    const errors = collectErrors(p, 'page')
    await p.goto(pathToFileURL('dist/Apogee.html').href + '?mode=' + mode)
    const click = (a: string) =>
      p
        .locator('[data-do="' + a + '"]:visible')
        .first()
        .click({ timeout: 5000 })
    await click('flightPlan')
    const file = p.waitForEvent('filechooser')
    await p.getByRole('button', { name: 'Import', exact: true }).click()
    const config = fourBoosters()
    const chooser = await file
    await chooser.setFiles({
      name: 'Quartet.json',
      mimeType: 'application/json',
      buffer: Buffer.from(writeBlueprint('Quartet', config)),
    })
    if (mode === 'career') {
      await p.getByText(/Research the parts/).waitFor({ timeout: 3000 })
      assert.equal(await p.locator('[data-do="recall-0"]').count(), 0)
    } else {
      await click('recall-0')
      assert.deepEqual((await profile(p)).config, config)
      await click('toWorkshop')
      await click('paint-7')
      await click('flightPlan')
      const pending = p.waitForEvent('download')
      await p.getByRole('button', { name: 'Export', exact: true }).click()
      const result = readBlueprint(await readFile(await (await pending).path(), 'utf8'))
      assert.deepEqual(result, { name: 'Quartet', config: { ...config, paint: 7 } })
      await click('acceptPlan')
      await click('stage')
    }
    assert.deepEqual(errors, [])
    await p.close()
  }
} finally {
  await browser.close()
}
