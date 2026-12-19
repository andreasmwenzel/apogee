import { friendNotices } from '../ui/kit/friend-notices.ts'
import type { Visits } from '../hosted/visits.ts'
import type { Host } from './controllers.ts'
import Header from '../ui/Header.svelte'
import Room from '../ui/dialogs/Room.svelte'
import { surface } from '../ui/surface.svelte.ts'
import { $, modal, dialog } from './markup.ts'
export function createRooms(
  { s, tickFleet, vessels }: Host<'s' | 'tickFleet' | 'vessels'>,
  access?: () => Visits,
  beforeVisit?: () => Promise<string | undefined>,
) {
  const navigation = surface(Header)
  const showRoom = dialog(Room, 'room')
  let focusFriend: string | undefined
  function roomStatus() {
    const visits = access?.()
    const { status, count } = s.fleet
    const online = status === 'online'
    const label = s.shared
      ? s.shared.name + ' · ' + count + ' crew'
      : online
        ? count + ' online'
        : status === 'offline'
          ? 'Offline'
          : 'Connecting'
    navigation.paint($('header'), {
      view: s.view,
      flying: !!s.f,
      status,
      label,
      system: s.system,
      visits,
      paused: !!s.f && !s.shared && s.pause,
      openFriends: (id?: string) => {
        focusFriend = id
        flightRoom()
      },
      pending: !!visits?.requests.length || friendNotices(visits?.friends, Date.now()).length > 0,
      shared: !!s.shared,
      tracked: vessels.entries.length,
    })
    if (modal.open && modal.dataset.kind === 'room') flightRoom()
  }
  function inviteURL(room: string) {
    const url = new URL(s.system ? '/index.html' : location.pathname, location.href)
    url.search = new URLSearchParams({
      room,
      mode: document.body.classList.contains('expedition') ? 'campaign' : s.career ? 'career' : 'sandbox',
    }).toString()
    return url.href
  }
  function flightRoom() {
    const { status, count, callsign, room } = s.fleet
    const label = s.shared
      ? s.shared.name +
        (s.shared.host ? ' · Host' : '') +
        ' · ' +
        (s.shared.authority?.online.length ?? count) +
        ' online'
      : status === 'online'
        ? callsign + ' · ' + count + ' online · ' + room
        : status === 'offline'
          ? 'Offline'
          : 'Connecting'
    const visits = access?.()
    showRoom(visits ? 'Friends' : location.pathname === '/visit' ? 'Crew' : 'Multiplayer', {
      beforeVisit,
      focusFriend,
      visits,
      paused: !s.shared && !!s.f && s.pause,
      label,
      career: s.career,
      local: !s.system,
      publicRoom: room === 'public',
      shared: s.shared && { ...s.shared },
      flying: !!s.f,
      node: !!s.f?.node,
      invite:
        s.system || location.pathname === '/visit'
          ? ''
          : s.shared
            ? location.href
            : room
              ? inviteURL(room)
              : '',
      join: joinRoom,
    })
    focusFriend = undefined
  }
  function joinRoom(room: string) {
    if (!tickFleet.join(room)) return
    if (!s.system) history.replaceState(null, '', inviteURL(room))
    flightRoom()
  }
  return { roomStatus, flightRoom, joinRoom }
}
