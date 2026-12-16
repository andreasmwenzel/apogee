<script lang="ts">
  import { X } from 'lucide'
  import ActionButton from '../components/ActionButton.svelte'
  let { title }: { title: string } = $props()
</script>

<div class="title">
  <h2>{title}</h2>
  <ActionButton a="close" i={X} label="Close" size={20} />
</div>
