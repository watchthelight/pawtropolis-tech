<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import { showTime } from '$lib/shared/merch/labels';
	let { data, form } = $props();
</script>

<div class="stack">
	<p><a href="/dashboard/merch/products">Products</a></p>
	<h1>Artwork</h1>
	<p class="muted">A variant only sells when the design printed on it is approved. When the file at the supplier changes, start a new revision and approve that.</p>
	<Notice {form} />
	<div class="cols">
		{#each data.artworks as artwork (artwork.ref)}
			<section class="card stack">
				<div class="row between"><h2>{artwork.ref}</h2><span class="pill {artwork.approved ? 'good' : 'warn'}">{artwork.approved ? 'Approved' : 'Not approved'}</span></div>
				<p class="muted">Revision {artwork.revision}, on {artwork.variants} variants{artwork.approved_at ? `. Approved ${showTime(artwork.approved_at)}` : ''}</p>
				{#if artwork.approved}
					<div class="row">
						<form method="POST" action="?/revision" use:enhance><input type="hidden" name="ref" value={artwork.ref} /><button class="btn small">The file changed</button></form>
						<form method="POST" action="?/revoke" use:enhance><input type="hidden" name="ref" value={artwork.ref} /><button class="btn small danger">Take approval back</button></form>
					</div>
				{:else}
					<form class="stack tight" method="POST" action="?/approve" use:enhance>
						<input type="hidden" name="ref" value={artwork.ref} />
						<label class="check"><input type="checkbox" name="seen" required /> I checked the print file and we have the right to sell it</label>
						<div><button class="btn small primary">Approve</button></div>
					</form>
				{/if}
			</section>
		{:else}<p class="card muted">No design yet. They appear when a supplier item with a design is imported.</p>{/each}
	</div>
</div>
