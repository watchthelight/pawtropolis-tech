<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<!-- What the last form did. Read out by a screen reader when it appears. -->
<script lang="ts">
	let { form }: { form: { message?: string; ok?: boolean } | null | undefined } = $props();
</script>

<div role="status">
	{#if form?.message}
		<p class="notice {form.ok ? 'good' : 'bad'}">{form.message}</p>
	{/if}
</div>
