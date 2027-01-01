<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import { showTime } from '$lib/shared/merch/labels';
	import { FileUp, Plug, RefreshCw, Scale } from 'lucide-svelte';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	const ABILITY: Record<string, string> = {
		testConnection: 'Test the connection',
		listProducts: 'Read the product list',
		getAvailability: 'Check stock before an order',
		estimateCosts: 'Ask for costs',
		quoteShipping: 'Ask for shipping rates',
		submitOrder: 'Send orders',
		getOrder: 'Look up an order',
		cancelOrder: 'Cancel an order',
		tracking: 'Send tracking numbers'
	};
</script>

<div class="stack">
	<div class="row between">
		<h1>Suppliers</h1>
		<div class="row">
			<a class="btn" href="{BASE}/suppliers/compare"><Scale size={16} /> Compare costs</a>
			<a class="btn primary" href="{BASE}/suppliers/import"><FileUp size={16} /> Import a file</a>
		</div>
	</div>
	<Notice {form} />

	{#if data.suppliers.length === 0}
		<div class="card stack">
			<h2>No supplier yet</h2>
			<p class="muted">Import the product list a supplier exports, or connect a sample supplier to try the whole workflow with made-up goods.</p>
		</div>
	{/if}

	<div class="cols">
		{#each data.suppliers as supplier (supplier.id)}
			<section class="card stack">
				<div class="row between">
					<h2><a href="{BASE}/suppliers/{supplier.id}">{supplier.name}</a></h2>
					<span class="row">
						{#if supplier.is_sample}<span class="pill info">Sample</span>{/if}
						<span class="pill {supplier.state === 'connected' ? 'good' : 'bad'}">{supplier.state === 'connected' ? 'Connected' : 'Disconnected'}</span>
					</span>
				</div>
				<dl class="facts">
					<dt>Way in</dt><dd>{supplier.connectorLabel}</dd>
					<dt>Store</dt><dd>{supplier.store_id}, {supplier.currency}</dd>
					<dt>Catalog</dt><dd>{supplier.products} {supplier.products === 1 ? 'product' : 'products'}, {supplier.variants} {supplier.variants === 1 ? 'variant' : 'variants'}, {supplier.listed} in your shop</dd>
					<dt>Last read</dt><dd>{showTime(supplier.last_sync_at)}</dd>
				</dl>
				{#if supplier.last_error}<p class="notice bad">{supplier.last_error} ({showTime(supplier.last_error_at)}). The last good data is still in use.</p>{/if}
				{#if supplier.open_changes > 0}
					<p class="notice warn"><a href="{BASE}/suppliers/{supplier.id}#changes">{supplier.open_changes} changes to look at</a></p>
				{/if}
				<div class="row">
					{#if supplier.state === 'connected'}
						<a class="btn small" href="{BASE}/products/add?supplier={supplier.id}">Browse products</a>
						{#if supplier.abilities.some((a) => a.name === 'listProducts' && a.has)}
							<form method="POST" action="?/sync" use:enhance><input type="hidden" name="id" value={supplier.id} /><button class="btn small"><RefreshCw size={13} /> Sync now</button></form>
						{/if}
						{#if supplier.abilities.some((a) => a.name === 'testConnection' && a.has)}
							<form method="POST" action="?/test" use:enhance><input type="hidden" name="id" value={supplier.id} /><button class="btn small">Test</button></form>
						{/if}
					{:else}
						<form method="POST" action="?/reconnect" use:enhance><input type="hidden" name="id" value={supplier.id} /><button class="btn small">Connect again</button></form>
					{/if}
				</div>
				<details>
					<summary>What works by itself</summary>
					<ul class="plain">
						{#each supplier.abilities as ability (ability.name)}
							<li><span class={ability.has ? 'good' : 'muted'}>{ability.has ? 'Automatic' : 'By hand'}:</span> {ABILITY[ability.name]}{#if !ability.has}<br /><span class="faint">{ability.manual}</span>{/if}</li>
						{/each}
					</ul>
				</details>
				{#if supplier.state === 'connected'}
					<details>
						<summary>Disconnect</summary>
						<p class="muted">Its products stop selling at once. Orders, prices and history stay.</p>
						<form method="POST" action="?/disconnect" use:enhance><input type="hidden" name="id" value={supplier.id} /><button class="btn small danger">Disconnect {supplier.name}</button></form>
					</details>
				{/if}
			</section>
		{/each}
		{#each data.samples as sample (sample.key)}
			<section class="card stack sample">
				<h2>{sample.label}</h2>
				<p class="muted">A made-up supplier for trying things out. It never appears in a live shop.</p>
				<form method="POST" action="?/connect" use:enhance><input type="hidden" name="key" value={sample.key} /><button class="btn small"><Plug size={13} /> Connect the sample</button></form>
			</section>
		{/each}
	</div>

	<section class="card stack">
		<h2>Last imports and syncs</h2>
		{#if data.history.length === 0}
			<p class="muted">Nothing was imported yet.</p>
		{:else}
			<div class="scroll">
				<table>
					<thead><tr><th>When</th><th>Supplier</th><th>Source</th><th>Result</th><th class="r">New</th><th class="r">Changed</th><th class="r">Same</th><th class="r">Gone</th></tr></thead>
					<tbody>
						{#each data.history as entry (entry.id)}
							<tr>
								<td class="num">{showTime(entry.at)}</td><td>{entry.supplier_name ?? ''}</td><td>{entry.file_name ?? 'Sync'}</td>
								<td><span class="pill {entry.status === 'complete' ? 'good' : entry.status === 'failed' ? 'bad' : 'warn'}">{entry.status}</span></td>
								<td class="r num">{entry.created}</td><td class="r num">{entry.changed}</td><td class="r num">{entry.unchanged}</td><td class="r num">{entry.removed}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		{/if}
	</section>
</div>

<style>
	.sample {
		border-style: dashed !important;
	}
</style>
