<script lang="ts">
  let { displayName, save }: { displayName: string; save: (name: string) => Promise<boolean> } = $props()
  let draft = $state<string>()
  let saving = $state(false)
  let feedback = $state('')
  const value = $derived(draft ?? displayName)
  async function submit(event: SubmitEvent) {
    event.preventDefault()
    if (saving || !value.trim()) return
    saving = true
    try {
      if (!(await save(value.trim()))) throw Error()
      draft = undefined
      feedback = 'Display name saved.'
    } catch {
      feedback = 'Could not save. Your draft is still here.'
    } finally {
      saving = false
    }
  }
</script>

<section>
  <form onsubmit={submit}>
    <label for="name">Display name</label>
    <input
      id="name"
      {value}
      oninput={(e) => {
        draft = e.currentTarget.value
        feedback = ''
      }}
      disabled={saving}
      required
      maxlength="32"
      autocomplete="nickname"
    />
    <button class="primary" disabled={saving || !value.trim()}>Save</button>
    <p role="status">{feedback}</p>
  </form>
  <footer><a href="/systems">Manage solar systems →</a></footer>
</section>
