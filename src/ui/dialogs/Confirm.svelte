<script lang="ts">
  import ActionButton from '../components/ActionButton.svelte'
  let { message, action, label, text }: { message: string; action: string; label: string; text: string } =
    $props()
</script>

<p>{message}</p>
<ActionButton a={action} {label} class="primary wide">{text}</ActionButton>
