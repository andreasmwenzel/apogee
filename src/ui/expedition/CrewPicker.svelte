<script lang="ts">
  import { crewMember } from '../../crew.ts'
  import { ChevronLeft, ChevronRight } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  let { id }: { id: string } = $props()
  const member = $derived(crewMember(id))
</script>

<div class="crewPicker" role="group" aria-label="EVA crew">
  <ActionButton a="crewPrev" i={ChevronLeft} label="Previous EVA crew member" />
  <span aria-live="polite">
    <b>{member.name}</b>
    <small>{member.helmet ?? 'No helmet'}</small>
  </span>
  <ActionButton a="crewNext" i={ChevronRight} label="Next EVA crew member" />
</div>
