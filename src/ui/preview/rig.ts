// The lab supplies the pump circuit. Flight still owns aerodynamics, fuel use,
// thrust, joint failure and motion. Nothing in the lab writes a pilot profile.
import { start, step, system, measure } from '../../flight/sim.ts'
import { structure } from '../../flight/structure.ts'
import { design } from '../../vehicle/parts.ts'

export const cases = {
  coast: { name: 'Aligned control', speed: 900, angle:0, backup:false },
  load: { name: 'Off-axis entry', speed: 1600, angle:0.55, backup:false },
  mirror: { name: 'Mirrored entry', speed: 1600, angle:-0.55, backup:false },
  backup: { name: 'Backup circuit', speed:1600, angle:0.55, backup:true },
}
export function rig(scenario: keyof typeof cases) {
  const {speed,angle,backup}=cases[scenario]
  const f=start(system(),2,design({boost:0}),false)
  f.y+=16500
  f.vx=speed
  f.vy=-180
  f.pitch=Math.atan2(speed,-180)+angle
  const roots=structure(f).fins
  const source=roots[0].id
  const initial=f.stages[0].fuel
  let joules=10000
  let volts=0
  let delivery=0
  function tick(){
    const connected=structure(f).ids.has(source) || backup
    const dt=1/60
    const demand=480*dt
    const power=connected? Math.min(joules,demand):0
    joules-=power
    volts=28*power/demand
    delivery+=(volts/28-delivery)*0.3
    if(delivery<1e-5) delivery=0
    f.throttle=delivery*0.25
    step(f,dt)
  }
  function sample(){
    return {
      time:f.t,altitude:measure(f).alt,q:f.q,volts,delivery,used:initial-f.stages[0].fuel,
      thrust:f.thrust??0,angle,rate:f.rate,backup,
      fins:roots.map(({id,x})=>{
        const state=f.finState?.[id]
        const loss=f.finLosses?.find(o=>o.id===id)
        return {id,side:x>0?'Right':'Left',temperature:state?.temperature??loss?.temperature??0,
          bend:state?.bend??0,damage:state?.damage??1,lost:loss?.time}
      })
    }
  }
  return {f,tick,sample}
}
