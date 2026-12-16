<script lang="ts">
  import type { Side, StackNode } from '../../vehicle/parts.ts'
  import { separatorOf } from '../../vehicle/assembly.ts'
  import { Unlink, X } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  let { target, i, j }: { target: StackNode | Side; i: number; j?: number } = $props()
</script>

{#if target.separator != null}
  {@const name = separatorOf(target)?.name ?? 'Built-in joint'}
  <div class="branch">
    <ActionButton a="category-separator" i={Unlink}>
      {j != null ? target.copies + '× ' : ''}
      {name}
    </ActionButton>
    <ActionButton a={'unfit-' + i + (j == null ? '' : '-' + j)} i={X} size={14} label={'Remove ' + name} />
  </div>
{/if}
