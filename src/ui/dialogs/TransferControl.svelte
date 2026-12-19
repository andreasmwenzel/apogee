<script lang="ts">
  import ActionButton from '../components/ActionButton.svelte'
</script>

<h2 id="transfer-title">Transfer control to this device?</h2>
<p>
  You’re already playing on another device. Transferring control will return that device to the solar system
  picker. You’ll resume the last synced save. Unsynced changes stay on the other device.
</p>
<form method="dialog" class="choices">
  <ActionButton type="submit" variant="secondary" value="cancel">Cancel</ActionButton>
  <ActionButton type="submit" variant="primary" value="transfer">Transfer control</ActionButton>
</form>

<style>
  form.choices {
    display: grid;
    grid-template-columns: 2fr 3fr;
    align-items: stretch;
  }
</style>
