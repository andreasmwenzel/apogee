import { localScale } from '../world/ground.ts'
import { padHeight, terraGround } from '../world/terra.ts'

// The east edge of one apron clears the next. Pilot slots are stable until disconnect.
export const pads = Array.from({ length: 8 }, (_, index) => {
  const metres = index * 100
  const x = metres * localScale
  return { id: index + 1, metres, x, y: terraGround(x, 0) - padHeight }
})
