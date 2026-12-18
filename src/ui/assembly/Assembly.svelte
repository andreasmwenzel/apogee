<script lang="ts">
  import { available } from '../../cooperative/protocol.ts'
  import type { AppState } from '../../app/profile.ts'
  import type { MoveStage } from '../../app/controllers.ts'
  import Progress from '../research/Progress.svelte'
  import PipeTool from './PipeTool.svelte'
  import { matchingPipes, tankPorts } from '../../vehicle/plumbing.ts'
  import { radial, fuelPump, parachute, spine, partOf, problem } from '../../vehicle/assembly.ts'
  import StageToggle from '../staging/StageToggle.svelte'
  import { canopyIcon } from '../staging/model.ts'
  import {
    Info,
    ArrowLeftRight,
    Fuel,
    Mountain,
    Copy,
    Magnet,
    SlidersHorizontal,
    Scan,
    ClipboardList,
    Rocket,
    Flame,
    GripVertical,
    Undo2,
    Redo2,
    X,
  } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import Zoom from '../components/Zoom.svelte'
  import { num } from '../components/model.ts'
  import { parts } from '../../vehicle/parts.ts'
  import { draftPerformance } from '../../flight/propulsion.ts'
  import StageList from '../flight/StageList.svelte'
  import VehicleSummary from '../vehicle-summary/VehicleSummary.svelte'
  import PartLibrary from '../part-library/PartLibrary.svelte'
  import { symbols } from '../part-library/model.ts'
  import Stand from './Stand.svelte'
  import JointRow from './JointRow.svelte'
  let { s, moveStage }: { s: AppState; moveStage: MoveStage } = $props()
  const config = $derived(s.config)
  const body = $derived(s.bodies[s.site])
  const stats = $derived(draftPerformance(config, body))
  const nodes = $derived(spine(config))
  let routing = $state(false)
  let mirror = $state(true)
  const ports = $derived(tankPorts(nodes))
  const editing = $derived(routing && ports.length > 1 && !s.dragPart)
  function tankNumbers(ids: number[]) {
    return [...new Set(ids.map((id) => ports.findIndex((p) => p.id === id) + 1))]
      .sort((a, b) => a - b)
      .join(', ')
  }
  const partCount = $derived(
    (s.config.pipes?.length ?? 0) +
      nodes.reduce(
        (sum, n) =>
          sum +
          1 +
          Number(n.separator != null && n.separator >= 0) +
          n.sides.reduce(
            (count, m) =>
              count +
              m.copies * ((m.engine == null ? 1 : 2) + Number(m.separator != null && m.separator >= 0)),
            0,
          ),
        0,
      ),
  )
  const utilities = $derived(nodes.flatMap((n) => n.sides.filter((m) => m.slot === 'utility')))
</script>

{#snippet pipeList()}
  {#if config.pipes?.length}
    <h3>Fuel pumps · {config.pipes.length}</h3>
    <div class="stackParts">
      {#each config.pipes as link, i}
        {@const peers = routing && mirror ? matchingPipes(ports, config.pipes, i) : [link]}
        {@const suffix = peers.length > 1 ? '-all' : ''}
        {#if peers[0] === link}
          <div class="branch">
            <ActionButton
              a={'pipe-reverse-' + i + suffix}
              label={'Reverse pump ' + (i + 1)}
              i={ArrowLeftRight}
            >
              {tankNumbers(peers.map((p) => p.from))} → {tankNumbers(peers.map((p) => p.to))} · {peers.length *
                fuelPump.rate} kg/s
            </ActionButton>
            <ActionButton a={'pipe-remove-' + i + suffix} label={'Remove pump ' + (i + 1)} i={X} size={14} />
          </div>{/if}
      {/each}
    </div>
  {/if}
{/snippet}
{#if !editing}<PartLibrary {s} {stats} />{/if}
<div class="buildSide">
  <div class="panel summary">
    <VehicleSummary {s} {stats} build />
    {#if s.config.pod != null}<ActionButton
        a={parachute(s.config) ? 'staging' : 'addPack'}
        class="soft wide jointButton"
        i={canopyIcon}
      >
        {parachute(s.config)
          ? 'Parachute fitted'
          : nodes[0]?.separator == null
            ? 'Add stage parachute'
            : 'Add parachute'}
      </ActionButton>{/if}
    {#if stats && s.career && s.site === 2 && s.lab.level < 3}<Stand {s} />{/if}
    {#if s.career}<Progress {s} />{/if}
    <h3>Assembly · {partCount}</h3>
    <div class="stackParts">
      {#each nodes as n, i}
        <div>
          <ActionButton data-source={String(i)} a={'category-' + n.slot} i={symbols[n.slot]}>
            <span>{partOf(n).name}</span>
            <Icon i={GripVertical} size={14} />
          </ActionButton>
          <ActionButton a={'discard-' + i} label={'Remove ' + partOf(n).name} i={X} size={14} />
        </div>
        {@const parent = n.sides.find(radial)}
        {#each n.sides as m, j}
          <div class="branch">
            <ActionButton data-source={i + '-' + j} a={'category-' + m.slot} i={symbols[m.slot]}>
              {m.copies > 1 ? m.copies + '× ' : ''}
              {partOf(m).name}{m.onRadial && parent ? ' · ' + partOf(parent).name : ''}
            </ActionButton>
            <ActionButton
              a={m.slot === 'utility' ? 'remove-' + utilities.indexOf(m) : 'discard-' + i + '-' + j}
              label={'Remove ' + partOf(m).name}
              i={X}
              size={14}
            />
          </div>
          <JointRow target={m} {i} {j} />
          {#if m.slot === 'tank'}
            <div class="branch">
              <ActionButton
                data-source={m.engine != null ? i + '-' + j + '-engine' : undefined}
                a="category-engine"
                i={Flame}
              >
                {m.engine == null ? 'Open engine mount' : parts.engine[m.engine].name}
              </ActionButton>
              {#if m.engine != null}<ActionButton
                  a={'discard-' + i + '-' + j + '-engine'}
                  label="Remove side engines"
                  i={X}
                  size={14}
                />{/if}
            </div>{/if}
        {/each}
        <JointRow target={n} {i} />
      {/each}
    </div>
    {#if !editing}{@render pipeList()}{/if}
    {#if stats}
      <h3>Propellant</h3>
      <StageList stack={stats.stack} />
    {/if}
    {#if !stats && s.site === 2 && available(s.shared, 'fieldTrip')}<ActionButton
        a="fieldTrip"
        class="soft wide"
        i={Mountain}
      >
        Explore Terra
      </ActionButton>{/if}
  </div>
  {#if !s.dragPart}<StageToggle {s} {moveStage} {stats} />{/if}
</div>
{#if !nodes.length && !s.dragPart}<div class="emptyBay">
    Drag a pod, tank or engine anywhere in the bay
  </div>{/if}

{#if editing}
  <PipeTool {s} {ports} pipes={config.pipes ?? []} {pipeList} bind:mirror close={() => (routing = false)} />
{:else}
  <div class="buildTools group">
    {#if ports.length > 1 && !s.dragPart}<ActionButton
        a="openPipes"
        label="Connect fuel tanks"
        i={Fuel}
        size={15}
        onclick={() => (routing = true)}
      >
        <span>Pumps</span>
      </ActionButton>{/if}
    <ActionButton
      a="symmetry"
      aria-keyshortcuts="X"
      label="Cycle symmetry · X · 1×, 2× or 4× · Fins and radial parachutes start in pairs"
      i={Copy}
      size={15}
    >
      <span>{s.mountPreview?.linked ? 'Linked' : 'Symmetry'}</span>
      {s.mountPreview?.linked
        ? s.mountPreview.linked + '×'
        : s.symmetry === 1 && ['fins', 'chute'].includes(s.dragPart?.slot ?? s.category)
          ? 'Auto'
          : s.symmetry + '×'}<kbd>X</kbd>
    </ActionButton>
    <ActionButton
      a="angleSnap"
      aria-keyshortcuts="C"
      label="Cycle angle snap · C · 15°, 5° or free"
      i={Magnet}
      size={15}
    >
      <span>Snap</span>{s.angleSnap ? s.angleSnap + '°' : 'Free'}<kbd>C</kbd>
    </ActionButton>
    {#if nodes.length > 0 && !s.dragPart}<ActionButton
        a="staging"
        label="Staging"
        i={SlidersHorizontal}
        size={15}
      >
        <span>Staging</span>
      </ActionButton>{/if}
    {#if nodes.length > 0}<small>
        {s.dragPart && s.dragSource
          ? s.dragSource.i === 0 && s.dragSource.j == null
            ? 'Move whole vehicle'
            : 'Align the dots to attach · Esc to cancel'
          : stats
            ? stats.stack.length + ' powered stage' + (stats.stack.length === 1 ? '' : 's')
            : problem(s.config)}
      </small>{/if}
  </div>
{/if}
<div class="buildBottom">
  <div class="group">
    <ActionButton a="resetZoom" class="compactFit" i={Scan} label="Reset camera" />
    <ActionButton a="undo" i={Undo2} disabled={!s.past.length} label="Undo" />
    <ActionButton a="redo" i={Redo2} disabled={!s.future.length} label="Redo" />
    {#if nodes.length && !s.dragPart}<ActionButton
        a="inspectParts"
        label="Inspect parts · G"
        i={Info}
        size={15}
      />{/if}
  </div>
  <Zoom {s} />
  <ActionButton
    a="flightPlan"
    i={ClipboardList}
    class="soft planBuild"
    label={stats ? 'Flight plan' : 'Blueprints'}
  >
    {stats ? 'Flight plan' : 'Blueprints'}
  </ActionButton>
  <span>
    {#if stats}
      TWR <b>{num(stats.ratio, 2)}</b>
    {:else}{partCount + (partCount === 1 ? ' part' : ' parts')}{/if}
  </span>
  <ActionButton a="pad" label="To launchpad" i={Rocket} class="primary">To launchpad</ActionButton>
</div>
<div id="mount-target" hidden></div>
<div id="attachmentNodes"></div>
<div id="part-ghost" hidden>
  <span></span>
</div>
