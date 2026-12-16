<script lang="ts">
  // Each notification restarts the timer, even when the text repeats.
  let { message }: { message?: { text: string } } = $props()
  let visible = $state(false)
  $effect(() => {
    if (!message) return
    visible = true
    const timer = setTimeout(() => (visible = false), 3000)
    return () => clearTimeout(timer)
  })
</script>

<div id="notice" class:show={visible} role="status">{message?.text ?? ''}</div>
