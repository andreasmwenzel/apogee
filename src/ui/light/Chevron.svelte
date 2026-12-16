<script lang="ts">
  import type { AppState } from '../../app/profile.ts'
  import { ChevronDown, ChevronUp } from 'lucide'
  import Icon from '../components/Icon.svelte'
  let { s }: { s: AppState } = $props()
</script>

<Icon i={s.lightPanel ? ChevronUp : ChevronDown} size={14} />
