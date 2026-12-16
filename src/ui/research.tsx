import type { AppState } from '../app/profile.ts'
import type { Flight } from '../flight/sim.ts'

import { useState } from 'preact/hooks'
import { Check, Lock, FlaskConical, ChevronRight, Mountain } from 'lucide'
import { B, Icon, dist } from './components.tsx'
import { available } from '../vehicle/parts.ts'
import { ranks, projects, research, projectById } from '../progress/career.ts'

export function Progress({ s }: { s: AppState }) {
  const { lab } = s
  const next = research(lab)
  const target = next && !lab.earned.includes(next.gate.id) ? next.gate : null
  return (
    <B a="program" class="programLink" label="Research and flight results">
      <Icon i={FlaskConical} size={19} />
      <span>
        <small>
          {String(lab.level).padStart(2, '0')} · {ranks[lab.level - 1].name}
        </small>
        {next?.ready
          ? 'Research ' + next.name
          : target
            ? target.description
            : next
              ? lab.balance + ' / ' + next.cost + ' science'
              : lab.earned.length + ' discoveries'}
      </span>
      <Icon i={ChevronRight} size={16} />
    </B>
  )
}
export function Research({ s }: { s: AppState }) {
  const { lab } = s
  const next = research(lab)
  const [level, setLevel] = useState(lab.level)
  const [field, setField] = useState(false)
  const terra = projects.filter((p) => ['relaySite', 'grove', 'basalt', 'quartz', 'uplink'].includes(p.id))
  const goals = field ? terra : projects.filter((p) => p.level === level && !terra.includes(p))
  const parts = available(level).filter((p) => p.tier === level)
  return (
    <div class="researchLab">
      <div class="labHead">
        <span>
          <small>
            Career · {lab.level} / {ranks.length}
          </small>
          <strong>{ranks[lab.level - 1].name}</strong>
        </span>
        <span>
          <small>Best altitude</small>
          <strong>{dist(lab.best)}</strong>
        </span>
        <span>
          <small>Science</small>
          <strong>{lab.balance}</strong>
        </span>
      </div>
      <div class="labTrack">
        {ranks.map((r, i) => (
          <button
            key={r.name}
            type="button"
            aria-pressed={!field && level === i + 1}
            class={i < lab.level ? 'known' : ''}
            onClick={() => {
              setLevel(i + 1)
              setField(false)
            }}
          >
            <Icon i={i < lab.level ? Check : Lock} size={13} />
            {String(i + 1).padStart(2, '0')}
          </button>
        ))}
        <button aria-pressed={field} onClick={() => setField(true)}>
          <Icon i={Mountain} size={16} /> Terra
        </button>
      </div>
      <div class="labSection">
        <h3>{field ? 'Terra fieldwork' : ranks[level - 1].name}</h3>
        <small>
          {goals.filter((p) => lab.earned.includes(p.id)).length} / {goals.length} complete
        </small>
      </div>
      <div class="objectives">
        {goals.map((p) => (
          <div class={lab.earned.includes(p.id) ? 'done' : ''}>
            <b>{lab.earned.includes(p.id) ? '✓' : '◇'}</b>
            <span>
              <strong>{p.name}</strong>
              <small>{p.description}</small>
            </span>
            <b>+{p.points}</b>
          </div>
        ))}
      </div>
      {!field && (
        <div class="labParts">
          <b>
            {level <= lab.level ? 'Available' : 'Unlocks'} · {parts.length}
          </b>{' '}
          {parts.map((p) => p.name).join(' · ')}
        </div>
      )}
      {field && !s.f && (
        <B a="fieldTrip" i={Mountain} class="soft wide">
          Explore Terra
        </B>
      )}
      {next && (
        <div class="labNext">
          <span>
            <small>Next · {next.cost} science</small>
            <strong>{next.name}</strong>
            <small>
              {lab.earned.includes(next.gate.id)
                ? next.parts.map((p) => p.name).join(' · ')
                : 'Requires ' + next.gate.name + ' · ' + next.gate.description}
            </small>
          </span>
          <B a="unlock" disabled={!next.ready} class="primary">
            {next.ready ? 'Research' : Math.min(lab.balance, next.cost) + ' / ' + next.cost}
          </B>
        </div>
      )}
    </div>
  )
}
export function TestReport({ f }: { f: Flight }) {
  const run = f.testFlight
  if (!run) return null
  return (
    <div class="testResults">
      {run.number && (
        <span>
          Test flight {run.number} · {dist(run.terraPeak ?? 0)}
          <b>
            {(run.terraPeak ?? 0) > (run.previous ?? 0) ? 'Personal best' : 'Best ' + dist(run.previous ?? 0)}
          </b>
        </span>
      )}
      {run.earned.map((id) => (
        <span>
          {projectById[id].name} <b>+{projectById[id].points} science</b>
        </span>
      ))}
      {run.separations.map((stage) => (
        <span>
          {stage.name} · {Math.round(stage.t ?? 0)} s
          <b>{Math.round((100 * stage.fuel) / stage.full)}% left</b>
        </span>
      ))}
    </div>
  )
}
