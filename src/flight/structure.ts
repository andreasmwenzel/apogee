import type { Flight } from './sim.ts'
import type { Design, Side } from '../vehicle/parts.ts'
import { geometry, mountHeight, parallel, radial, compose, mountId } from '../vehicle/assembly.ts'
import { parts } from '../vehicle/catalog.ts'
import { clamp } from './orbital-math.ts'

export interface FinState {
  temperature: number
  bend: number
  rate: number
  damage: number
}

export interface FinLoss {
  id: string
  time: number
  temperature: number
  mass: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
}

type Craft = Pick<Flight,'config'|'hull'|'stages'|'capsule'>
const count = (f:Craft) => f.capsule ? 0 : f.stages.length

// The launch address allocates a local key once. Materialize it before any filtering.
// A ship's registry ID scopes these keys when comparing different ships.
export function liveNodes(f:Craft) {
  const nodes = structuredClone(geometry(f.hull ?? f.config,count(f)).rows.map(row=>row.n))
  for(const [i,n] of nodes.entries()){
    for(const [j,m] of n.sides.entries()) m.ids ??= Array.from({length:m.copies},(_,k)=>mountId(i,j,k))
    if(!parallel(f.stages[0])) n.sides=n.sides.filter(m=>!radial(m))
  }
  return nodes
}

export function compileStructure(config:Design, retained:number){
  const layout=geometry(config,retained)
  const fins: Array<{id:string;rank:number; x:number;y:number;z:number;mass:number;lift:number}>=[]
  const ids = new Set<string>()
  for(const {n,p,i,rank,base} of layout.rows){
    ids.add('body-'+i)
    for(const [j,m] of n.sides.entries()){
      if(radial(m) && retained<layout.sideRank) continue
      for(let k=0;k<m.copies;k++){
        const id=m.ids?.[k] ?? mountId(i,j,k)
        if(ids.has(id))throw Error('Duplicate part ID')
        ids.add(id)
        if(m.slot!=='fins') continue
        const a=m.angle+2*Math.PI*k/m.copies
        const part=parts.fins[m.index]
        fins.push({id,rank,x:1.35*Math.sin(a),z:1.35*Math.cos(a),y:base+mountHeight(p,m.at)-layout.height,mass:part.dry/2,lift:part.lift/2})
      }
    }
  }
  return {config,retained,ids,fins}
}

const models=new WeakMap<Flight,ReturnType<typeof compileStructure>>()
export function structure(f:Flight){
  const config=f.hull??f.config
  const old=models.get(f)
  if(old?.config===config && old.retained===count(f))return old
  const model=compileStructure(config,count(f))
  models.set(f,model)
  return model
}

export function bindStructure(f:Flight){
  const model=structure(f)
  const state:Record<string,FinState>={}
  for(const {id} of model.fins) state[id]=f.finState?.[id]??{temperature:f.temperature,bend:0,rate:0,damage:0}
  if(model.fins.length) f.finState=state
  else delete f.finState
  return model
}

// A damped root hinge in radians. The previous bend changes the incidence at
// the next substep. Heat flux is W/m² and the exposed skin stores J/(m² K).
export function advanceFin(s:FinState,side:number,q:number,flux:number,skin:number,dt:number,stiffness=1){
  const incidence=clamp(side-s.bend,-1,1)
  const pressure=q*Math.max(0.05,1+1.6*incidence)
  const h=Math.min(dt,1/60)
  if(q>0){
    s.rate+=(pressure/4200-225*stiffness*s.bend-22*s.rate)*h
    s.bend=clamp(s.bend+s.rate*h,0,0.65)
  }else{
    s.bend*=Math.exp(-12*dt)
    s.rate*=Math.exp(-22*dt)
  }
  const heat=flux*Math.max(0.1,1+2*incidence)
  const conduction=32*(skin-s.temperature)
  const cooling=4e-8*(s.temperature**4-285**4)
  s.temperature=Math.max(3,s.temperature+dt*(heat+conduction-cooling)/900)
  const strength=260000*(1-0.8*clamp((s.temperature-390)/320))
  const overload=pressure/strength-1
  if(overload>0)s.damage=clamp(s.damage+dt*overload*4)
  return s.damage>=1
}

// First moment of axial fin drag. The existing vehicle drag already includes
// the area of all retained fins. Apply only its offset moment here.
export function finMoment(f:Flight,rank:number){
  let x=0,z=0
  if(f.finLosses?.length)for(const fin of structure(f).fins)if(fin.rank===rank){
    x+=fin.x*fin.lift
    z+=fin.z*fin.lift
  }
  return {x,z}
}

function survivingCopies(m:Side,failed:Set<string>):Side[]{
  if(m.slot!=='fins'||!m.ids?.some(id=>failed.has(id)))return [m]
  return m.ids.flatMap((id,k)=>failed.has(id)?[]:[{...m,ids:[id],angle:m.angle+2*Math.PI*k/m.copies,copies:1}])
}

export function advanceStructure(f:Flight,alpha:number,dt:number){
  if(!f.finState)return
  const model=structure(f)
  let failed:Set<string>|undefined
  const cross=Math.sin(alpha)
  const right=cross*Math.cos(f.bank),north=cross*Math.sin(f.bank)
  for(const fin of model.fins){
    const state=f.finState[fin.id]
    const side=(right*fin.x+north*fin.z)/1.35
    if(advanceFin(state,side,f.q,f.heatFlux,f.temperature,dt)){
      failed??=new Set()
      failed.add(fin.id)
    }
  }
  if(!failed)return
  const nodes=liveNodes(f)
  for(const n of nodes)n.sides=n.sides.flatMap(m=>survivingCopies(m,failed))
  for(const fin of model.fins){
    if(!failed.has(fin.id))continue
    const host=f.stages[f.stages.length-fin.rank]
    host.dry-=fin.mass
    host.lift=Math.max(0,(host.lift??0)-fin.lift)
    const {id,x,y,z,mass}=fin
    const yaw=f.yawRate??0,roll=f.rollRate??0
    f.finLosses??=[]
    f.finLosses.push({id,time:f.t,temperature:f.finState[id].temperature,mass,x,y,z,
      vx:f.rate*y+roll*z,vy:-f.rate*x+yaw*z,vz:-yaw*y-roll*x})
  }
  f.hull=compose(f.config,nodes)
  bindStructure(f)
  f.event='Fin attachment failed · '+[...failed].join(', ')
}
