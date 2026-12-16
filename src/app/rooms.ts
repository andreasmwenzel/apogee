import type { Host } from './controllers.ts'
import Header from '../ui/Header.svelte'
import Room from '../ui/dialogs/Room.svelte'
import { surface } from '../ui/surface.svelte.ts'
import { $, modal, dialog } from './markup.ts'
export function createRooms({ s, tickFleet }: Host<'s' | 'tickFleet'>) {
  const navigation = surface(Header)
  const showRoom = dialog(Room, 'room')
  function roomStatus() {
    const { status, count, room } = s.fleet
    const params = new URLSearchParams(location.search)
    if (
      location.protocol !== 'file:' &&
      !s.system &&
      room &&
      params.has('scale') &&
      params.get('scale') !== String(s.scale)
    ) {
      history.replaceState(null, '', inviteURL(room))
    }
    const online = status === 'online'
    const label = online ? count + ' online' : status === 'offline' ? 'Offline' : 'Connecting'
    navigation.paint($('header'), { view: s.view, flying: !!s.f, countdown: !!s.count, status, label })
    if (modal.open && modal.dataset.kind === 'room') flightRoom()
  }
  function inviteURL(room: string) {
    const url = new URL(s.system ? '/index.html' : location.pathname, location.href)
    url.search = new URLSearchParams({
      room,
      scale: String(s.scale),
      mode: document.body.classList.contains('expedition') ? 'campaign' : s.career ? 'career' : 'sandbox',
    }).toString()
    return url.href
  }
  function flightRoom() {
    const { status, count, callsign, room } = s.fleet
    const label =
      status === 'online'
        ? callsign + ' · ' + count + ' online · ' + room
        : status === 'offline'
          ? 'Offline'
          : 'Connecting'
    showRoom('Multiplayer', {
      label,
      publicRoom: room === 'public',
      invite: room ? inviteURL(room) : '',
      join: joinRoom,
    })
  }
  function joinRoom(room: string) {
    if (!tickFleet.join(room)) return
    if (!s.system) history.replaceState(null, '', inviteURL(room))
    flightRoom()
  }
  return { roomStatus, flightRoom, joinRoom }
}
