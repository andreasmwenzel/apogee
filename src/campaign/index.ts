import { localKey } from '../app/storage.ts'
import type { AppState } from '../app/profile.ts'
import type { DeckState, Dispatch, Mission, Result } from './types.ts'
import { required } from '../required.ts'
import type { Models } from '../render/palette.ts'
import { complete } from '../vehicle/parts.ts'
import { surface, displayState } from '../ui/surface.svelte.ts'
import { createBackdrop } from '../orbit-art/index.ts'
import { mount as launch } from '../ascent/index.ts'
import { mount as dock } from '../approach/index.ts'
import { mount as land } from '../descent/index.ts'
import Deck from './Deck.svelte'
import { records, logResult, reserve } from './record.ts'
import { handoff } from './handoff.ts'
import { contract, cargo } from './contracts.ts'
import { score } from './score.ts'

const legs = [launch, dock, land]

export interface CampaignHost {
  onFlight: Mission['onFlight']
  grant(points: number): void
  submit(index: number, score: number): void
  room(): void
  full(): void
  sound(): void
  leave(command: 'sandbox' | 'build' | 'continue', checkpoint: ReturnType<typeof handoff> | null): void
}

export function campaign(s: AppState, models: Models, host: CampaignHost) {
  const shell = required(document.querySelector<HTMLElement>('#expedition'))
  const canvas = required(shell.querySelector('canvas'))
  const menu = required(shell.querySelector<HTMLElement>('#deck'))
  const mission = required(shell.querySelector<HTMLElement>('#mission'))
  const main = required(document.querySelector('main'))
  const key = localKey('apogee-expeditions-v1', s.system)
  let stored: unknown
  try {
    const source = localStorage.getItem(key)
    if (source) stored = JSON.parse(source)
  } catch {}
  const log = records(stored)
  const state: DeckState = {
    index: Math.max(
      0,
      log.findIndex((entry) => !entry.best),
    ),
    book: false,
    manifest: false,
    mode: 0,
    report: null,
  }
  let backdrop: ReturnType<typeof createBackdrop> | undefined,
    music: ReturnType<typeof score> | undefined,
    cleanup: (() => void) | null = null,
    last = -Infinity
  const deck = surface(Deck)
  function paint() {
    deck.paint(menu, { log: [...log], state: { ...state }, s: displayState(s), dispatch })
  }
  function open() {
    shell.hidden = false
    document.body.classList.add('expedition')
    main.inert = true
    backdrop ??= models.create(createBackdrop, canvas)
    canvas.hidden = menu.hidden = false
    mission.hidden = true
    last = -Infinity
    paint()
  }
  function persist() {
    try {
      localStorage.setItem(key, JSON.stringify(log))
    } catch {}
  }
  function showDeck(result: Result | null) {
    cleanup?.()
    cleanup = null
    mission.replaceChildren()
    delete document.body.dataset.sortie
    state.report = result
    if (result) {
      state.previous = logResult(log, state.index, result)
      const job = required(state.job)
      if (result.success && job.mode) {
        const entry = log[state.index]
        const bit = 1 << job.mode
        const paid = entry.contracts & bit
        const met = job.met(result)
        if (met && !paid) {
          entry.contracts |= bit
          host.grant(10)
        }
        result.detail =
          cargo[job.mode] +
          ' · ' +
          job.target +
          (met ? (paid ? ' · Complete' : ' · +10 science') : ' · Missed')
      }
      persist()
      if (result.success) host.submit(state.index, Math.max(1, Math.round(result.score)))
      if (s.sound) music?.play(result.success ? 'success' : 'failure')
    }
    music?.active(s.sound)
    open()
  }
  function play() {
    const { index } = state,
      leg = index % 3
    host.onFlight(null)
    music?.active(false)
    menu.hidden = canvas.hidden = true
    mission.hidden = false
    document.body.dataset.sortie = ['ascent', 'approach', 'descent'][leg]
    state.job = contract(index, state.mode, log[index].clears, s.config)
    const options: Mission = {
      models,
      job: state.job,
      finish: (result) => showDeck(result),
      exit: () => showDeck(null),
      level: Math.floor(index / 3),
      reserve: reserve(log, index),
      sound: s.sound,
      best: log[index].best,
      config: s.config,
      name: s.name,
      onFlight: host.onFlight,
    }
    cleanup = legs[leg](mission, options)
  }
  function dispatch(...[command, value]: Parameters<Dispatch>) {
    if (command === 'sound') host.sound()
    if (s.sound && window.AudioContext) music ??= score()
    music?.active(s.sound)
    if (s.sound) music?.play(command === 'play' ? 'start' : 'select')
    if (command === 'play' && !complete(s.config)) return leave('build')
    if (command === 'play') return play()
    if (command === 'room') return host.room()
    if (command === 'full') return host.full()
    if (command === 'manifest') state.manifest = !state.manifest
    if (command === 'load') {
      state.mode = value
      state.manifest = false
    }
    if (command === 'book') state.book = !state.book
    if (command === 'pick' || command === 'next') {
      if (command === 'pick') {
        state.index = value
        state.book = false
      } else if (state.index === 8) state.book = true
      else state.index++
      state.report = null
    }
    if (command === 'sandbox' || command === 'build' || command === 'continue') return leave(command)
    paint()
  }
  function leave(command: 'sandbox' | 'build' | 'continue') {
    host.onFlight(null)
    shell.hidden = true
    document.body.classList.remove('expedition')
    main.inert = false
    music?.active(false)
    const checkpoint = command === 'continue' ? handoff(state.index, required(state.report), s.config) : null
    state.report = null
    host.leave(command, checkpoint)
  }
  function frame(now: number, changed: boolean) {
    if (cleanup || shell.hidden) return
    if (changed) paint()
    if (!document.hidden && now - last >= 1000 / 30 - 1) {
      backdrop?.draw(now / 1000, state.index % 3, Math.floor(state.index / 3))
      last = now
    }
  }
  document.addEventListener('keydown', (e) => {
    if (e.target instanceof Element && e.target.closest('[data-chat]')) return
    if (
      shell.hidden ||
      cleanup ||
      document.querySelector('dialog')?.open ||
      e.repeat ||
      e.altKey ||
      e.ctrlKey ||
      e.metaKey
    )
      return
    if (state.manifest) {
      if (e.key === 'Escape') dispatch('manifest')
      return
    }
    if (state.book) {
      if (e.key === 'Escape') dispatch('book')
      return
    }
    if (e.key === 'Escape' && state.report) dispatch('pick', state.index)
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      dispatch('pick', (state.index + (e.key === 'ArrowLeft' ? 8 : 1)) % 9)
    }
    if (
      (e.key === ' ' || e.key === 'Enter') &&
      !(e.target instanceof Element && e.target.closest('button'))
    ) {
      e.preventDefault()
      dispatch(state.report?.success ? 'next' : 'play')
    }
  })
  return {
    open,
    frame,
    recover(site: number) {
      const index = (site - 6) * 3 + 2
      const entry = log[index]
      if (!entry || entry.returned) return false
      entry.returned = true
      persist()
      host.grant(25)
      state.index = (index + 1) % 9
      return true
    },
    get active() {
      return !shell.hidden
    },
  }
}
