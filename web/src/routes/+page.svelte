<script lang="ts">
  import Orbit from '../lib/Orbit.svelte'
</script>

<svelte:head><title>Apogee · Private flight</title></svelte:head>
<main class="welcome">
  <div class="detail">
    <Orbit />
    <div class="content">
      <small>Private flight</small>
      <h1>Apogee</h1>
      <p>Build a spacecraft, plan your orbit and fly the mission.</p>
      <a class="primary" data-sveltekit-reload href="/login">Sign in</a>
    </div>
  </div>
</main>
