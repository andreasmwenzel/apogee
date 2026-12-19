import type { Runtime } from '../app/controllers.ts'
import type { Save } from '../fleet/snapshot.ts'
import type { Input } from '../cooperative/transfer.ts'
import { fingerprint } from '../cooperative/transfer.ts'
import { integer, record } from '../validation.ts'

export function promote(
  id: string,
  ticket: string,
  attempt: string,
  runtime: Runtime,
  prepare: () => Promise<Save>,
) {
  const url = new URL('/host-flight?' + new URLSearchParams({ system: id, prepare: '1' }), location.href)
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:'
  const ws = new WebSocket(url)
  return new Promise<WebSocket>((resolve, reject) => {
    const inputs: Input[] = []
    let tick = 0
    let next = Infinity
    let timer = 0
    let timeout = 0
    let done = false
    function clean() {
      done = true
      window.clearTimeout(timeout)
      window.clearInterval(timer)
      runtime.transfer = undefined
      ws.onclose = ws.onmessage = null
    }
    function fail() {
      if (done) return
      clean()
      ws.close()
      reject(Error('Could not match flight'))
    }
    function send(data: object) {
      if (ws.readyState !== ws.OPEN) return fail()
      ws.send(JSON.stringify(data))
      window.clearTimeout(timeout)
      timeout = window.setTimeout(fail, 12000)
    }
    function compare() {
      next = Infinity
      send({ tick, inputs, proof: fingerprint([runtime.session.snapshot()]) })
      inputs.length = 0
    }
    function step() {
      tick++
      if (tick === next) compare()
    }
    async function start() {
      // prepare captures before its first await. Keep logging while upload runs.
      const session = runtime.session
      const pending = prepare()
      runtime.transfer = {
        input: (command) => inputs.push({ tick, command: structuredClone(command) }),
        step,
      }
      timer = window.setInterval(() => {
        if (session !== runtime.session) return fail()
        if (!session.state.f || session.state.f.end || session.state.pause) step()
      }, 1000 / 60)
      const save = await pending
      if (done) return
      const base = Math.floor(save.world.fleet.clock * 60)
      tick += base
      for (const input of inputs) input.tick += base
      send({ head: save.operation, ticket, attempt })
    }
    ws.onclose = fail
    timeout = window.setTimeout(fail, 12000)
    ws.onmessage = (event: MessageEvent<string>) => {
      const data: unknown = JSON.parse(event.data)
      if (!record(data)) return fail()
      if (data.probe) send({ pong: true })
      else if (data.ready) void start().catch(fail)
      else if (integer(data.compare)) next = Math.max(tick + 3, data.compare + 4)
      else if (integer(data.cut)) {
        if (data.cut <= tick) return fail()
        next = data.cut
      } else if (integer(data.owned)) {
        compare()
        clean()
        resolve(ws)
      } else fail()
    }
  })
}
