<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { stateLabel, stateTone } from '$lib/shared/merch/labels';
	let { state }: { state: string } = $props();
</script>

<span class="pill {stateTone(state)}">{stateLabel(state)}</span>
