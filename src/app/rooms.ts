import type { Host } from './controllers.ts'
import { required } from '../required.ts'
import {
  Volume2,
  VolumeX,
  Globe,
  Users,
  Satellite,
  ClipboardList,
  Rocket,
  Orbit,
  Boxes,
  Settings,
} from 'lucide'
import { $, modal, button, icon, escapeText, ui, dialog } from './markup.ts'

export function createRooms({ s, tickFleet }: Host<'s' | 'tickFleet'>) {
  function header() {
    $('nav').innerHTML = (
      [
        ['pad', Rocket, s.f ? 'Flight' : 'Launchpad'],
        ['build', Boxes, 'Assembly'],
        ['map', Orbit, 'System Map'],
      ] as const
    )
      .map(([id, i, title]) =>
        button(
          id,
          title,
          icon(i, 17) + '<span>' + title + '</span>',
          s.view === id ? 'selected' : '',
          !!s.count || (id === 'build' && !!s.f),
        ),
      )
      .join('')
    const lobby = s.view === 'pad' && !s.f && !s.count
    const worlds =
      location.protocol === 'file:' || s.count
        ? ''
        : button('worlds', 'Worlds', icon(Globe, 18) + '<span>Worlds</span>', 'worldsLink')
    if (s.worlds) {
      $('aside').innerHTML =
        worlds + ui('sound', s.sound ? Volume2 : VolumeX, 'Toggle sound') + ui('help', ClipboardList, 'Help')
      return
    }
    $('aside').innerHTML =
      worlds +
      (!s.count
        ? button(
            'tracking',
            'Fleet · F · Switch ships with [ and ]',
            icon(Satellite, 18) + '<span>Fleet</span>',
            'trackingLink',
          )
        : '') +
      (lobby ? button('room', 'Multiplayer', icon(Users, 17) + '<span></span>', 'roomLink') : '') +
      ui('program', ClipboardList, 'Mission control') +
      ui('settings', Settings, 'Settings')
    roomStatus()
  }
  function roomStatus() {
    const { status, callsign, count, room } = s.fleet
    const params = new URLSearchParams(location.search)
    if (
      location.protocol !== 'file:' &&
      room &&
      params.has('scale') &&
      params.get('scale') !== String(s.scale)
    ) {
      history.replaceState(null, '', inviteURL(room))
    }
    const online = status === 'online'
    const label = online ? count + ' online' : status === 'offline' ? 'Offline' : 'Connecting'
    const link = document.querySelector<HTMLElement>('.roomLink')
    if (link) {
      link.dataset.status = status
      required(link.querySelector('span')).textContent = label
    }
    if (modal.open && modal.dataset.kind === 'room') {
      $('#roomStatus').textContent = online ? callsign + ' · ' + label + ' · ' + room : label
    }
  }
  function inviteURL(room: string) {
    const url = new URL(location.pathname, location.href)
    url.search = new URLSearchParams({
      room,
      scale: String(s.scale),
      mode: document.body.classList.contains('expedition') ? 'campaign' : s.career ? 'career' : 'sandbox',
    }).toString()
    return url.href
  }
  function flightRoom() {
    const room = s.fleet.room
    const offline = location.protocol === 'file:'
    dialog(
      'Multiplayer',
      `
    <p id="roomStatus"></p>
    ${offline ? '' : button('worlds', 'Open shared worlds', 'Shared clock and flight atlas · Worlds', 'wide soft')}
    <p>Open the System Map to follow other pilots in green. Your ship appears in a stable orbit with the engines off. Each pilot controls their own clock.</p>
    <p>Earn 15 science together. Match orbital periods within 1% around the same world. Try the same target altitude in Flight plan.</p>
    ${
      offline
        ? '<p>Open Apogee through the game server to fly with friends. This offline copy works solo.</p>'
        : `<h3>Invite a pilot</h3>
      <p>Anyone with this link can join your room at the same planet scale.</p>
      <input readonly aria-label="Invite link" value="${room ? escapeText(inviteURL(room)) : ''}">
      ${button('copyInvite', 'Copy invite link', 'Copy invite link', 'primary wide', !room)}
      <h3>Switch rooms</h3>
      <form><input required aria-label="Room code" placeholder="Enter a room code" maxlength="32" pattern="[a-zA-Z0-9_\\-]+" title="Use letters, digits, hyphens or underscores">
        <button class="soft">Join</button></form>
      <div class="choices">${button('newRoom', 'Create room', 'Create room')}${button('publicRoom', 'Join public room', 'Public room', '', room === 'public')}</div>`
    }
    `,
      'room',
    )
    roomStatus()
    if (offline) return
    required(modal.querySelector('form')).onsubmit = (event) => {
      event.preventDefault()
      joinRoom(required(modal.querySelector<HTMLInputElement>('form input')).value)
    }
  }
  function joinRoom(room: string) {
    if (!tickFleet.join(room)) return
    history.replaceState(null, '', inviteURL(room))
    flightRoom()
  }
  async function copyInvite() {
    const field = required(modal.querySelector('input'))
    const button = required(modal.querySelector('[data-do="copyInvite"]'))
    try {
      await navigator.clipboard.writeText(field.value)
      button.textContent = 'Link copied'
    } catch {
      field.select()
      button.textContent = 'Copy the selected link'
    }
  }

  return { header, roomStatus, flightRoom, joinRoom, copyInvite }
}
