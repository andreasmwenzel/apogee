import { build } from 'vite'
import type { Page } from 'playwright'
import assert from 'node:assert/strict'
import { trace, type Trial } from './fleet-trace.ts'

// Bundle the same TypeScript executed by Node. Only the saved input and
// the final trace cross the thread boundary, never a tick-by-tick feed.
export async function compareWorker(page: Page, records: string[][], target: string) {
  const bundle = await build({
    configFile: false,
    logLevel: 'error',
    build: {
      write: false,
      lib: { entry: 'tests/harness/fleet-trace.ts', name: 'TrialRunner', formats: ['iife'] },
    },
  })
  const output = Array.isArray(bundle) ? bundle[0] : bundle
  if (!('output' in output)) throw Error('Expected worker bundle')
  const code = output.output[0].code + '\nself.onmessage=e=>self.postMessage(TrialRunner.trace(e.data))'
  const cases: Trial[] = [
    { records, target, ticks: 120, inputs: [] },
    {
      records,
      target,
      ticks: 120,
      inputs: [
        { at: 0, command: { type: 'steer', value: 1 } },
        { at: 40, command: { type: 'steer', value: 0 } },
      ],
    },
    { records, target, ticks: 120, inputs: [{ at: 0, command: { type: 'warp', value: 50 } }] },
  ]
  const expected = cases.map(trace)
  assert.ok(expected[0].contacts.length)
  assert.notDeepEqual(expected[0].path, expected[1].path)
  const actual = await page.evaluate(
    async ({ code, cases }) => {
      const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))
      const worker = new Worker(url)
      try {
        const results = []
        for (const trial of cases)
          results.push(
            await new Promise<ReturnType<typeof trace>>((resolve, reject) => {
              const timeout = setTimeout(() => reject(Error('Flight worker timed out')), 15000)
              worker.onerror = (e) => {
                clearTimeout(timeout)
                reject(Error(e.message))
              }
              worker.onmessage = (e: MessageEvent<ReturnType<typeof trace>>) => {
                clearTimeout(timeout)
                resolve(e.data)
              }
              worker.postMessage(trial)
            }),
          )
        return results
      } finally {
        worker.terminate()
        URL.revokeObjectURL(url)
      }
    },
    { code, cases },
  )
  let max = 0
  for (const [i, ref] of expected.entries()) {
    const sample = actual[i]
    assert.deepEqual(sample.contacts, ref.contacts)
    assert.equal(sample.stages, ref.stages)
    assert.equal(sample.end, ref.end)
    assert.equal(sample.path.length, ref.path.length)
    for (const [tick, pose] of ref.path.entries())
      for (const [j, value] of pose.entries()) max = Math.max(max, Math.abs(sample.path[tick][j] - value))
  }
  assert.ok(max < 1e-6)
  console.log(
    'Node and Chrome worker matched across',
    cases.length,
    'flights. Largest absolute component difference',
    max,
  )
}
