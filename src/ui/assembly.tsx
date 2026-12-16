import type { AppState } from '../app/profile.ts'
import type { MoveStage } from '../app/controllers.ts'
import type { Side, StackNode } from '../vehicle/parts.ts'
import { useMemo } from 'preact/hooks'
import { rehearse } from '../vehicle/rehearsal.ts'
import { Progress } from './research.tsx'
import { separatorOf, parachute, spine, partOf, problem } from '../vehicle/assembly.ts'
import { canopyIcon, StageToggle } from './staging.tsx'
import {
  Mountain,
  Plus,
  Copy,
  Unlink,
  SlidersHorizontal,
  ClipboardList,
  Check,
  Flame,
  GripVertical,
  Undo2,
  Redo2,
  X,
} from 'lucide'
import { B, Icon, num, Zoom, dist } from './components.tsx'
import { parts, complete } from '../vehicle/parts.ts'
import { tier } from '../progress/program.ts'
import { draftPerformance } from '../flight/propulsion.ts'
import { StageList } from './flight.tsx'
import { VehicleSummary } from './vehicle-summary.tsx'
import { PartLibrary, symbols } from './part-library.tsx'

function Stand({ s }: { s: AppState }) {
  const { bodies, site, config, past } = s
  const last = past.findLast((entry) => entry.config !== config)?.config
  const test = useMemo(() => rehearse(bodies, site, config, true), [bodies, site, config])
  const previous = useMemo(
    () => last && complete(last) && rehearse(bodies, site, last, true),
    [bodies, site, last],
  )
  if (!test.ap) return null
  const change = previous && previous.ap != null ? test.ap - previous.ap : 0
  return (
    <B class="testStand" a="flightPlan" label="Vertical test · Open flight plan">
      <span>
        <small>Vertical test</small>
        <strong>{dist(test.ap)}</strong>
      </span>
      {Number.isFinite(change) && Math.abs(change) > 1 ? (
        <span>
          <small>Change</small>
          <b class={change > 0 ? 'gain' : ''}>
            {change > 0 ? '+' : ''}
            {dist(change)}
          </b>
        </span>
      ) : (
        <span>
          <small>Core burn</small>
          <b>{num(test.steps[1].t, 1)} s</b>
        </span>
      )}
    </B>
  )
}
function JointRow({ target, i, j }: { target: StackNode | Side; i: number; j?: number }) {
  if (target.separator == null) return null
  const name = separatorOf(target)?.name ?? 'Built-in joint'
  return (
    <div class="branch">
      <B a="category-separator" i={Unlink}>
        {j != null ? target.copies + '× ' : ''}
        {name}
      </B>
      <B a={'unfit-' + i + (j == null ? '' : '-' + j)} i={X} size={14} label={'Remove ' + name} />
    </div>
  )
}
export function Assembly({ s, moveStage }: { s: AppState; moveStage: MoveStage }) {
  const stats = draftPerformance(s.config, s.bodies[s.site])
  const nodes = spine(s.config)
  const partCount = nodes.reduce(
    (sum, n) =>
      sum +
      1 +
      Number(n.separator != null && n.separator >= 0) +
      n.sides.reduce(
        (count, m) =>
          count + m.copies * ((m.engine == null ? 1 : 2) + Number(m.separator != null && m.separator >= 0)),
        0,
      ),
    0,
  )
  let mountIndex = 0
  return (
    <>
      <PartLibrary s={s} stats={stats} />
      <div class="panel summary">
        <VehicleSummary s={s} stats={stats} build />
        {s.config.pod != null && (
          <B
            a={parachute(s.config) ? 'staging' : 'addPack'}
            class="soft wide jointButton"
            i={canopyIcon}
            disabled={tier(s) < parts.chute[0].tier}
          >
            {parachute(s.config)
              ? 'Parachute fitted'
              : tier(s) < parts.chute[0].tier
                ? 'Parachute · Tier 2'
                : 'Add parachute'}
          </B>
        )}
        {stats && s.career && s.site === 2 && s.lab.level < 3 && <Stand s={s} />}
        {s.career && <Progress s={s} />}
        <h3>Assembly · {partCount}</h3>
        <div class="stackParts">
          {nodes.map((n, i) => (
            <>
              <div>
                <B data-source={String(i)} a={'category-' + n.slot} i={symbols[n.slot]}>
                  <span>{partOf(n).name}</span>
                  <Icon i={GripVertical} size={14} />
                </B>
                <B a={'discard-' + i} label={'Remove ' + partOf(n).name} i={X} size={14} />
              </div>
              {n.sides.map((m, j) => (
                <>
                  <div class="branch">
                    <B data-source={i + '-' + j} a={'category-' + m.slot} i={symbols[m.slot]}>
                      {m.copies > 1 ? m.copies + '× ' : ''}
                      {partOf(m).name}
                    </B>
                    <B
                      a={m.slot === 'utility' ? 'remove-' + mountIndex++ : 'discard-' + i + '-' + j}
                      label={'Remove ' + partOf(m).name}
                      i={X}
                      size={14}
                    />
                  </div>
                  <JointRow target={m} i={i} j={j} />
                  {m.slot === 'tank' && (
                    <div class="branch">
                      <B
                        data-source={m.engine != null ? i + '-' + j + '-engine' : undefined}
                        a="category-engine"
                        i={Flame}
                      >
                        {m.engine == null ? 'Open engine mount' : parts.engine[m.engine].name}
                      </B>
                      {m.engine != null && (
                        <B
                          a={'discard-' + i + '-' + j + '-engine'}
                          label="Remove side engines"
                          i={X}
                          size={14}
                        />
                      )}
                    </div>
                  )}
                </>
              ))}
              <JointRow target={n} i={i} />
            </>
          ))}
        </div>
        {stats && (
          <>
            <h3>Propellant</h3>
            <StageList stack={stats.stack} />
          </>
        )}
        {!stats && s.site === 2 && (
          <B a="fieldTrip" class="soft wide" i={Mountain}>
            Explore Terra
          </B>
        )}
      </div>
      {!nodes.length && !s.dragPart && (
        <div class="emptyBay">
          <Icon i={Plus} size={28} />
          <span>Drop here to start a stack</span>
        </div>
      )}
      {!s.dragPart && <StageToggle s={s} moveStage={moveStage} stats={stats} />}
      <div class="buildTools group">
        <B a="symmetry" label="Auto pairs propulsion and fins, single equipment · X" i={Copy} size={15}>
          <span>Symmetry</span> {s.symmetry === 1 ? 'Auto' : s.symmetry + '×'}
        </B>
        {nodes.length > 0 && !s.dragPart && (
          <B a="staging" i={SlidersHorizontal} size={15}>
            Staging
          </B>
        )}
        {nodes.length > 0 && (
          <small>
            {s.dragPart && s.dragSource
              ? s.dragSource.i === 0 && s.dragSource.j == null
                ? 'Move whole vehicle'
                : 'Align the dots to attach · Esc to cancel'
              : stats
                ? stats.stack.length + ' powered stage' + (stats.stack.length === 1 ? '' : 's')
                : problem(s.config)}
          </small>
        )}
      </div>
      <div class="buildBottom">
        <div class="group">
          <B a="undo" i={Undo2} disabled={!s.past.length} label="Undo" />
          <B a="redo" i={Redo2} disabled={!s.future.length} label="Redo" />
        </div>
        <Zoom s={s} />
        <B a="flightPlan" i={ClipboardList} class="soft planBuild" label="Flight plan">
          {stats ? 'Flight plan' : 'Blueprints'}
        </B>
        <span>
          {stats ? (
            <>
              TWR <b>{num(stats.ratio, 2)}</b>
            </>
          ) : (
            partCount + (partCount === 1 ? ' part' : ' parts')
          )}
        </span>
        <B a="pad" i={Check} class="primary" disabled={!stats}>
          To launchpad
        </B>
      </div>
      <div id="mount-target" hidden></div>
      <div id="attachmentNodes" />
      <div id="part-ghost" hidden>
        <span />
      </div>
    </>
  )
}
