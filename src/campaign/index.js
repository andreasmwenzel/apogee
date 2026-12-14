import { design } from '../parts.js'
import { render, h } from 'preact'
import { createBackdrop } from '../orbit-art/index.js'
import { mount as launch } from '../ascent/index.js'
import { mount as dock } from '../approach/index.js'
import { mount as land } from '../descent/index.js'
import { Deck } from './Deck.jsx'
import { records, logResult, reserve } from './record.js'
import { handoff } from './handoff.js'
import { contract, cargo } from './contracts.js'
import { score } from './score.js'
import './deck.css'

const key = 'apogee-expeditions-v1'
const legs = [launch, dock, land]

export function campaign(player, host) {
  // The academy supplies an orbital trainer until the workshop supports one.
  let s = player
  const shell = document.querySelector('#expedition')
  const canvas = shell.querySelector('canvas')
  const menu = shell.querySelector('#deck')
  const mission = shell.querySelector('#mission')
  const main = document.querySelector('main')
  let stored
  try {
    stored = JSON.parse(localStorage.getItem(key))
  } catch {}
  const log = records(stored)
  const state = {
    index: Math.max(
      0,
      log.findIndex((entry) => !entry.best),
    ),
    book: false,
    manifest: false,
    mode: 0,
    report: null,
  }
  let backdrop,
    music,
    cleanup,
    last = -Infinity
  function paint() {
    render(h(Deck, { log, state, s, dispatch }), menu)
  }
  function open() {
    s =
      player.career && player.lab.level < 4
        ? Object.assign(Object.create(player), {
            config: design({ paint: player.config.paint }),
            name: 'Kestrel · Trainer',
          })
        : player
    shell.hidden = false
    document.body.classList.add('expedition')
    main.inert = true
    backdrop ??= createBackdrop(canvas)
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
  function showDeck(result) {
    cleanup?.()
    cleanup = null
    mission.replaceChildren()
    delete document.body.dataset.sortie
    state.report = result
    if (result) {
      state.previous = logResult(log, state.index, result)
      const job = state.job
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
    cleanup = legs[leg](mission, {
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
    })
  }
  function dispatch(command, value) {
    if (command === 'sound') host.sound()
    if (s.sound && window.AudioContext) music ??= score()
    music?.active(s.sound)
    if (s.sound) music?.play(command === 'play' ? 'start' : 'select')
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
      if (command === 'next' && state.index === 8) state.book = true
      else state.index = command === 'next' ? state.index + 1 : value
      if (command === 'pick') state.book = false
      state.report = null
    }
    if (['sandbox', 'build', 'continue'].includes(command)) {
      host.onFlight(null)
      shell.hidden = true
      document.body.classList.remove('expedition')
      main.inert = false
      music?.active(false)
      const checkpoint = command === 'continue' ? handoff(state.index, state.report, s.config.paint) : null
      state.report = null
      host.leave(command, checkpoint)
      return
    }
    paint()
  }
  function frame(now, changed) {
    if (cleanup || shell.hidden) return
    if (changed) paint()
    if (!document.hidden && now - last >= 1000 / 30 - 1) {
      backdrop.draw(now / 1000, state.index % 3, Math.floor(state.index / 3))
      last = now
    }
  }
  document.addEventListener('keydown', (e) => {
    if (
      shell.hidden ||
      cleanup ||
      document.querySelector('dialog').open ||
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
    if ((e.key === ' ' || e.key === 'Enter') && !e.target.closest('button')) {
      e.preventDefault()
      dispatch(state.report?.success ? 'next' : 'play')
    }
  })
  return {
    open,
    frame,
    recover(site) {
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
