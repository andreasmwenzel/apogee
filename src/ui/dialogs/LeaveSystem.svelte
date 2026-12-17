<script lang="ts">
  import ActionButton from '../components/ActionButton.svelte'
  let { account }: { account: boolean } = $props()
</script>

<p>
  You’ll return to {account ? 'your pilot account' : 'the solar system picker'}. Ships and designs stay in
  this browser.
</p>
<div class="choices">
  <ActionButton a="close">Stay</ActionButton>
  <a class="primary" href={account ? '/account' : '/systems'}>Leave system</a>
</div>

<style>
  a {
    display: grid;
    place-items: center;
    flex: 1;
    border-radius: 9px;
    text-decoration: none;
  }
</style>
