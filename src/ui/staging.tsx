import type { AppState } from '../app/profile.ts'
import type { Flight } from '../flight/sim.ts'
import { required } from '../required.ts'
import type { MoveStage } from '../app/controllers.ts'
import type { StageAction } from '../vehicle/staging.ts'
import type { StageMove } from '../vehicle/staging.ts'
import type { ComponentChildren } from 'preact'
import type { IconNode } from 'lucide'
import { useState, useLayoutEffect, useRef } from 'preact/hooks'
import { useStageDrag } from './stage-drag.ts'
import {
  ArrowUp,
  ArrowDown,
  Flame,
  GripVertical,
  Layers,
  LockKeyhole,
  LockKeyholeOpen,
  Minus,
  Plus,
  SlidersHorizontal,
  Unlink,
  X,
} from 'lucide'
import { B, Icon, num } from './components.tsx'
import { parts, complete } from '../vehicle/parts.ts'
import { mounts, parachutes, partOf, problem, separatorOf, spine } from '../vehicle/assembly.ts'
import {
  actionId,
  maxStageGroups,
  rearrange,
  sequenceKey,
  stageHardware,
  stageSequence,
} from '../vehicle/staging.ts'
import { tier } from '../progress/program.ts'
import { performanceAt } from '../flight/propulsion.ts'
import { deploymentSafety } from '../flight/parachute.ts'

export const canopyIcon: IconNode = [
  [
    'path',
    { d: 'M2 11a10 10 0 0 1 20 0H2Zm0 0 9 9m11-9-9 9M8 11l3 9m5-9-3 9M8 11Q8 4 12 1q4 3 4 10M10 20h4v3h-4z' },
  ],
]
const packLabels = ['Main', 'Drogue', 'Radial']
const verbs = { ignite: 'Ignite', drop: 'Separate', deploy: 'Deploy' }
const axialIcon: IconNode = [['path', { d: 'M3 10h18M3 14h18M8 6l4-4 4 4M8 18l4 4 4-4' }]]
const radialIcon: IconNode = [['path', { d: 'M10 3v18M14 3v18M6 8l-4 4 4 4M18 8l4 4-4 4' }]]
const iconFor = (a: StageAction) =>
  a.kind === 'ignite' ? Flame : a.kind === 'deploy' ? canopyIcon : a.radial ? radialIcon : axialIcon
export const nameOf = (a: StageAction) => (a.covered ? 'Arm' : verbs[a.kind]) + ' ' + a.part
const caution = (a: StageAction) =>
  a.skipped
    ? 'Leaves with an earlier separation'
    : a.releases
      ? 'Releases ' + a.releases + ' stages'
      : a.covered
        ? 'Ignites when exposed'
        : null

function Hardware({ s }: { s: AppState }) {
  const nodes = spine(s.config),
    packs = parachutes(s.config)
  const joints = [...mounts(nodes, false), ...mounts(nodes, true)]
  return (
    <div class="jointList">
      {s.config.pod != null &&
        parts.chute.map((p) => {
          const pack = packs.find((m) => m.index === p.index)
          const copies = pack?.copies ?? (p.radial ? (s.symmetry === 4 ? 4 : 2) : 1)
          return (
            <div>
              <Icon i={canopyIcon} size={16} />
              <span>
                {copies > 1 ? copies + '× ' : ''}
                {p.name}
                <small>
                  {p.drogue ? 'Braking' : 'Landing'} · {p.maxQ / 1000} kPa limit
                </small>
              </span>
              <B
                class="soft"
                a={p.index ? 'stagePack-' + p.index : 'stagePack'}
                disabled={!pack && tier(s) < p.tier}
                i={pack ? X : Plus}
                size={14}
                label={(pack ? 'Remove ' : 'Add ') + p.name}
              >
                {pack ? 'Remove' : tier(s) < p.tier ? 'Tier ' + p.tier : 'Add · ' + p.dry * copies + ' kg'}
              </B>
            </div>
          )
        })}
      {joints.map(({ host, branch, target }) => {
        const fitted = target.separator != null
        const p = separatorOf(target) ?? parts.separator[branch != null ? 1 : 0]
        const required = target.slot !== 'pod'
        return (
          <div>
            <Icon i={Unlink} size={16} />
            <span>
              {branch != null ? target.copies + '× ' : ''}
              {partOf(target).name}
              <small>
                {target.separator === -1 ? 'Built-in joint' : p.name}
                {!required && !fitted ? ' · Optional' : ''}
              </small>
            </span>
            <B
              a={'joint-' + host + (branch != null ? '-' + branch : '')}
              class={'soft' + (!fitted && required ? ' needed' : '')}
              disabled={!fitted && tier(s) < p.tier}
              i={fitted ? X : Plus}
              size={14}
              label={(fitted ? 'Remove ' : 'Fit ') + p.name + ' · ' + partOf(target).name}
            >
              {fitted ? 'Remove' : tier(s) < p.tier ? 'Tier ' + p.tier : 'Fit'}
            </B>
          </div>
        )
      })}
    </div>
  )
}

function Safety({ f, index, detail = false }: { f: Flight; index: number; detail?: boolean }) {
  const { state, reason } = deploymentSafety(f, index)
  return (
    <small class={'deployment ' + state} title={reason}>
      {state}
      {detail ? ' · ' + reason : ''}
    </small>
  )
}
interface ActionProps {
  a: StageAction
  f: Flight | null
  sequence: StageAction[][]
  from: number
  moveStage: MoveStage
}
function MoveAction({ a, f, sequence, from, moveStage }: ActionProps) {
  const source = { from, id: actionId(a), sequence: sequenceKey(sequence) }
  const choices: { label: string; value: StageMove }[] = []
  function option(to: number, join: boolean, label: string) {
    const value = { ...source, to, join }
    if (rearrange(sequence, value, !f)) choices.push({ value, label })
  }
  option(from + 1, false, 'New stage after this one')
  option(from, false, 'New stage before this one')
  sequence.forEach((group, to) => {
    if (to === from) return
    const name = !f && to === 0 ? 'Launch' : group.map(nameOf).join(' + ') || 'Empty'
    option(to, true, numberOf(sequence.length - 1 - to) + ' · ' + name)
  })
  if (!choices.length) return null
  return (
    <select
      class="stageMove"
      aria-label={'Move ' + nameOf(a)}
      title={'Move ' + nameOf(a) + ' to another stage'}
      onChange={(e) => {
        const choice = choices[e.currentTarget.selectedIndex - 1]
        e.currentTarget.selectedIndex = 0
        if (choice) moveStage(choice.value)
      }}
    >
      <option disabled selected>
        Move
      </option>
      {choices.map(({ label }) => (
        <option>{label}</option>
      ))}
    </select>
  )
}

function StageItem({ a, f, sequence, from, moveStage }: ActionProps) {
  return (
    <div class={'stageItem ' + a.kind} data-move={actionId(a)} title={'Drag action · ' + nameOf(a)}>
      <Icon i={iconFor(a)} size={16} />
      <span>
        {nameOf(a)}
        {caution(a) && <small class="needed">{caution(a)}</small>}
        {a.kind === 'drop' ? (
          <small>{a.separator || 'Built-in joint'}</small>
        ) : a.kind === 'deploy' ? (
          f ? (
            <Safety f={f} index={a.pack} detail />
          ) : (
            <small>
              {parts.chute[a.pack].maxQ / 1000} kPa limit · {parts.chute[a.pack].area} m² per canopy
            </small>
          )
        ) : null}
      </span>
      <MoveAction a={a} f={f} sequence={sequence} from={from} moveStage={moveStage} />
      {a.timing != null && (
        <>
          <B
            a={'earlier-' + a.index}
            i={ArrowDown}
            size={16}
            disabled={a.timing === a.min}
            label={'Move earlier · ' + nameOf(a)}
          />
          <B
            a={'later-' + a.index}
            i={ArrowUp}
            size={16}
            disabled={a.timing === (a.max ?? 3)}
            label={'Move later · ' + nameOf(a)}
          />
        </>
      )}
    </div>
  )
}

const numberOf = (n: number) => String(n).padStart(2, '0')

function StageRows({
  sequence,
  f,
  moveStage,
  compact = false,
}: {
  sequence: StageAction[][]
  f: Flight | null
  moveStage: MoveStage
  compact?: boolean
}) {
  const [selected, select] = useState<string | null>(null)
  const grab = useStageDrag(sequence, !f, moveStage)
  const root = useRef<HTMLDivElement>(null)
  const reveal = useRef<number | null>(null)
  const key = sequenceKey(sequence)
  const next = f ? sequence.findIndex((row) => row.length) : 0
  useLayoutEffect(() => {
    if (reveal.current == null) return
    root.current?.querySelector('[data-stage="' + reveal.current + '"]')?.scrollIntoView({ block: 'nearest' })
    reveal.current = null
  }, [key])
  function gap(insert: number) {
    const label =
      insert === sequence.length
        ? 'Add stage after 00'
        : 'Add stage before ' + numberOf(sequence.length - 1 - insert)
    return (
      <B
        class="stageGap"
        data-insert={insert}
        i={Plus}
        size={15}
        label={label}
        disabled={sequence.length >= maxStageGroups}
        onClick={() => {
          reveal.current = insert
          moveStage({ sequence: key, insert })
        }}
      />
    )
  }
  return (
    <div
      ref={root}
      class={compact ? 'stageRail' : 'stageSequence'}
      id={compact ? 'stageRail' : undefined}
      role="group"
      aria-label="Stage sequence"
      onPointerDown={grab}
    >
      {sequence.map((group, i) => {
        const number = numberOf(sequence.length - 1 - i)
        const empty = !group.length
        const title = number + ' · ' + (empty ? 'Empty stage' : group.map(nameOf).join(' + '))
        const open = selected === title
        const launch = i === 0 && !f
        const handle = (
          <b
            class="stageNumber"
            data-move={launch || empty ? undefined : ''}
            title={launch ? 'Launch ignition' : empty ? title : 'Drag stage ' + number + ' to reorder'}
          >
            {!launch && !empty && <Icon i={GripVertical} size={14} />}
            <span>
              {number}
              {i === next && <em>{launch ? 'Launch' : 'Next'}</em>}
            </span>
          </b>
        )
        const items = group.map((a) => (
          <StageItem a={a} f={f} sequence={sequence} from={i} moveStage={moveStage} />
        ))
        const blank = (
          <div class="stageBlank">
            <span class={launch ? 'needed' : ''}>{launch ? 'Add ignition' : 'Drop here'}</span>
            {!launch && (
              <B
                i={Minus}
                size={15}
                label={'Remove empty stage ' + number}
                onClick={() => moveStage({ sequence: key, remove: i })}
              />
            )}
          </div>
        )
        return (
          <div
            class={compact ? 'stageStep' : 'stageGroup'}
            data-stage={i}
            data-next={i === next || undefined}
            data-empty={empty || undefined}
            key={title}
          >
            {gap(i + 1)}
            {i === 0 && f && gap(0)}
            {!compact ? (
              <>
                {handle}
                {empty ? blank : <div>{items}</div>}
              </>
            ) : empty ? (
              <div class="stageStrip">
                {blank}
                {handle}
              </div>
            ) : (
              <>
                <B
                  class="stageStrip"
                  label={title}
                  aria-expanded={open}
                  onClick={() => select(open ? null : title)}
                >
                  <span class="stageActions">
                    {group.map((a) => (
                      <span
                        class={'stageAction ' + a.kind + (a.skipped ? ' skipped' : '')}
                        data-move={actionId(a)}
                        title={
                          'Drag to another stage or + · ' + nameOf(a) + (caution(a) ? ' · ' + caution(a) : '')
                        }
                      >
                        <Icon i={iconFor(a)} size={16} />
                        <span>{a.part}</span>
                        {caution(a) && (
                          <strong class="needed" aria-label={caution(a) ?? undefined}>
                            !
                          </strong>
                        )}
                        {f && a.kind === 'deploy' && <Safety f={f} index={a.pack} />}
                      </span>
                    ))}
                  </span>
                  {handle}
                </B>
                {open && <div class="stageDetail">{items}</div>}
              </>
            )}
          </div>
        )
      })}
    </div>
  )
}

export function StageToggle({
  s,
  stats,
  sequence,
  moveStage,
}: {
  s: AppState
  stats?: ReturnType<typeof performanceAt> | null
  sequence?: StageAction[][]
  moveStage: MoveStage
}) {
  if (!sequence && stats) sequence = stageSequence({ stages: stats.stack, ...stageHardware(s.config) }, true)
  if (!sequence?.length) return null
  return (
    <div class="stageToggle">
      <B
        a="stageList"
        i={Layers}
        size={17}
        label={s.showStages ? 'Hide stage sequence' : 'Show stage sequence'}
        aria-expanded={!!s.showStages}
        aria-controls={s.showStages ? 'stageRail' : undefined}
      >
        {numberOf(sequence.length - 1 - (s.f ? sequence.findIndex((row) => row.length) : 0))}
      </B>
      {s.showStages && <StageRows sequence={sequence} f={s.f} moveStage={moveStage} compact />}
    </div>
  )
}

export function Staging({ s, moveStage }: { s: AppState; moveStage: MoveStage }) {
  const preflight = !s.f
  const stats = preflight && complete(s.config) ? performanceAt(s.config, s.bodies[s.site]) : null
  const plan = s.f || (stats && { stages: stats.stack, ...stageHardware(s.config) })
  const sequence = plan ? stageSequence(plan, preflight) : []
  return (
    <>
      <div class="stageMeta">
        <span>{s.name}</span>
        {preflight
          ? stats && <strong class={stats.ratio <= 1 ? 'needed' : ''}>TWR {num(stats.ratio, 2)}</strong>
          : 'Flight paused'}
      </div>
      {sequence.length > 0 ? (
        <>
          <p>
            Drag an action or use Move to choose its stage. Drop on + to split it out. Drag numbers to
            reorder. Space skips empty stages.
          </p>
          {preflight && !sequence[0].length && (
            <p class="needed">Move a booster or main engine ignition back to Launch.</p>
          )}
          <StageRows sequence={sequence} f={s.f} moveStage={moveStage} />
          <p>Orbit assist stages engines automatically.</p>
        </>
      ) : (
        <p>{!plan ? problem(s.config) : 'No staging actions left.'}</p>
      )}
      {plan && !plan.parachute && <p class="needed">No parachute fitted</p>}
      {plan?.chutes?.length === 1 && parts.chute[plan.chutes[0].index].drogue && (
        <p class="needed">A drogue slows descent. Fit a main or radial parachutes for landing.</p>
      )}
      {plan?.parachute && !plan.podSeparator && !s.f?.capsule && (
        <p class="needed">
          The parachute will carry the attached stage. Fit a separator under the pod to release it.
        </p>
      )}
      {preflight && <Hardware s={s} />}
      <B a="close" class="primary wide">
        Done
      </B>
    </>
  )
}

export function StageControls({
  s,
  children,
  moveStage,
}: {
  s: AppState
  children: ComponentChildren
  moveStage: MoveStage
}) {
  const f = required(s.f)
  const sequence = stageSequence(f)
  const group = sequence.find((row) => row.length)
  const next = group?.[0]
  const label = group?.map(nameOf).join(' + ')
  const nextPacks = group?.filter((a) => a.kind === 'deploy') ?? []
  return (
    <div class="panel stages">
      <div class="stageTools">
        <StageToggle s={s} sequence={sequence} moveStage={moveStage} />
        <B a="staging" i={SlidersHorizontal} size={15} label="Edit staging" />
        <B
          a="stageLock"
          i={f.stageLocked ? LockKeyhole : LockKeyholeOpen}
          size={15}
          aria-pressed={!!f.stageLocked}
          label={f.stageLocked ? 'Unlock manual staging' : 'Lock manual staging'}
        />
      </div>
      {!f.capsule && children}
      <div class="stageNext">{label ?? 'Staging complete'}</div>
      {group?.some(caution) && (
        <div class="chuteWarning">{group.map(caution).filter(Boolean).join(' · ')}</div>
      )}
      {nextPacks.map((a) => (
        <div class="chuteState">
          {nextPacks.length > 1 ? packLabels[a.pack] + ' · ' : ''}
          <Safety f={f} index={a.pack} detail={nextPacks.length === 1} />
        </div>
      ))}
      {f.capsule && !f.chuteDeployed && (
        <div class="chuteState">Shield {num((100 * (f.shield ?? 0)) / 48)}%</div>
      )}
      {f.chutes
        .filter((p) => p.deployed)
        .map((p) => (
          <div class={p.torn ? 'chuteWarning' : 'chuteState'}>
            {packLabels[p.index]} ·{' '}
            {p.torn ? 'Torn' : p.open ? num(p.open * 100) + '%' : 'Waiting for airflow'}
          </div>
        ))}
      <B a="stage" label={label} class="primary wide" disabled={s.pause || !next || f.stageLocked}>
        {f.stageLocked ? 'Locked' : 'Stage'} <kbd>SPACE</kbd>
      </B>
    </div>
  )
}
