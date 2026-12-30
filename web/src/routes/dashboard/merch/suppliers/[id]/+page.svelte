<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import { formatMoney } from '$lib/shared/merch/money';
	import { showTime } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	const FIELD: Record<string, string> = { cost: 'Cost', availability: 'Stock', retail: 'Suggested price', removed: 'Gone from the list', design_ref: 'Design', shipping_profile: 'Shipping profile' };
	const show = (field: string, value: string | null, currency: string) =>
		value === null ? 'none' : field === 'cost' || field === 'retail' ? formatMoney(Number(value), currency) : value;
</script>

<div class="stack">
	<p><a href="{BASE}/suppliers">Suppliers</a></p>
	<div class="row between">
		<h1>{data.supplier.name}</h1>
		<div class="row">
			<a class="btn" href="{BASE}/suppliers/import">Import a file</a>
			<a class="btn primary" href="{BASE}/products/add?supplier={data.supplier.id}">Browse products</a>
		</div>
	</div>
	<Notice {form} />

	<form id="changes" class="card stack" method="POST" action="?/accept" use:enhance>
		<h2>Changes at the supplier</h2>
		{#if data.changes.length === 0}
			<p class="muted">Nothing changed since you last looked.</p>
		{:else}
			<p class="muted">Accept a new cost to say you have seen it. Your shop prices only change on the Pricing page.</p>
			<div class="scroll">
				<table>
					<thead><tr><th></th><th>Item</th><th>What</th><th>Before</th><th>Now</th><th>Your price</th><th>When</th></tr></thead>
					<tbody>
						{#each data.changes as change (change.id)}
							<tr>
								<td><input type="checkbox" name="change" value={change.id} checked aria-label="Choose {change.sku}" /></td>
								<td>{#if change.product_id}<a href="{BASE}/products/{change.product_id}">{change.source_title}</a>{:else}{change.source_title}{/if}<br /><span class="faint">{change.sku}, {change.color} {change.size}</span></td>
								<td>{FIELD[change.field] ?? change.field}</td>
								<td class="num">{show(change.field, change.old_value, change.currency)}</td>
								<td class="num">{show(change.field, change.new_value, change.currency)}</td>
								<td class="num">{change.price === null ? 'none' : formatMoney(change.price)}{#if change.underFloor}<br /><a class="bad" href="{BASE}/pricing?product={change.product_id}">under the margin floor</a>{/if}</td>
								<td class="num faint">{showTime(change.at)}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="row"><button class="btn primary">Accept the chosen</button><button class="btn" formaction="?/dismiss">Put aside</button></div>
		{/if}
	</form>

	<section class="card stack">
		<h2>Imports and syncs</h2>
		<div class="scroll"><table>
			<thead><tr><th>When</th><th>Source</th><th>Result</th><th class="r">Read</th><th class="r">New</th><th class="r">Changed</th><th class="r">Gone</th></tr></thead>
			<tbody>{#each data.history as entry (entry.id)}
				<tr><td class="num">{showTime(entry.at)}</td><td>{entry.file_name ?? 'Sync'}</td><td>{entry.status}</td><td class="r num">{entry.rows_read}</td><td class="r num">{entry.created}</td><td class="r num">{entry.changed}</td><td class="r num">{entry.removed}</td></tr>
			{:else}<tr><td colspan="7" class="muted">Nothing yet</td></tr>{/each}</tbody>
		</table></div>
	</section>
</div>
