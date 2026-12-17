<script lang="ts">
  import { ArrowRight } from 'lucide'
  import Icon from '../../../src/ui/components/Icon.svelte'
  import Horizon from '../lib/Horizon.svelte'
</script>

<svelte:head><title>Sign in · Apogee</title></svelte:head>
<Horizon>
  <a class="primary" rel="external" href="/login">Sign in <Icon i={ArrowRight} /></a>
</Horizon>

<style>
  a.primary {
    display: flex;
    align-items: center;
    justify-content: space-between;
    width: min(12rem, 85vw);
    margin: 0;
    font-size: 17px;
    box-shadow: 0 4px 32px #02091688;
  }
  a.primary:hover {
    filter: brightness(1.12);
  }
</style>
