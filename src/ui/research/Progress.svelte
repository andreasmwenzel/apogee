<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { FlaskConical, ChevronRight } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  import Icon from '../components/Icon.svelte'
  import { ranks, research } from '../../progress/career.ts'
  let { s }: { s: AppState } = $props()
  const { lab } = $derived(s)
  const next = $derived(research(lab))
  const target = $derived(next && !lab.earned.includes(next.gate.id) ? next.gate : null)
</script>

<ActionButton a="program" class="programLink" label="Research and flight results">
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
</ActionButton>
