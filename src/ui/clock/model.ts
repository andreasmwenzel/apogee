import { onRails } from '../../flight/warp.ts'
import { time } from '../components/model.ts'

export const warpMode = (warp: number) => (warp === 1 ? '' : onRails(warp) ? 'Warp' : 'Physics')
export const warpRate = (warp: number) =>
  (warp >= 1000 && warp % 1000 === 0 ? warp / 1000 + 'k' : String(warp)) + '×'
// System time counts days from the first save in this system.
export const systemDate = (t: number) => 'Day ' + (Math.floor(t / 86400) + 1) + ' · ' + time(t % 86400)
