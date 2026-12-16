<script lang="ts">
  import ActionButton from '../components/ActionButton.svelte'
</script>

<div class="walkPad">
  {#each ['Up', 'Left', 'Down', 'Right'] as dir, i}
    <ActionButton a={'walk' + dir} label={'Walk ' + dir.toLowerCase()}>
      {'↑←↓→'[i]}
    </ActionButton>
  {/each}
</div>
