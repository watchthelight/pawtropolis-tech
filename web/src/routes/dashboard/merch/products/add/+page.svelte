<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/stores';
	import Notice from '$lib/components/merch/Notice.svelte';
	import State from '$lib/components/merch/State.svelte';
	import { formatMoney } from '$lib/shared/merch/money';
	import { showTime } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	let picked = $state<number[]>([]);
	const cost = (from: number | null, to: number | null, currency: string) => (from === null || to === null ? 'unknown' : from === to ? formatMoney(from, currency) : `${formatMoney(from, currency)} to ${formatMoney(to, currency)}`);
	const toPage = (n: number) => {
		const query = new URLSearchParams($page.url.searchParams);
		query.set('page', String(n));
		return `?${query}`;
	};
</script>

<div class="stack">
	<p><a href="{BASE}/products">Products</a></p>
	<h1>Add from supplier</h1>
	<Notice {form} />
	{#if !data.result}
		<div class="card stack"><h2>No supplier is connected</h2><p><a href="{BASE}/suppliers">Connect one or import a file</a>, then come back.</p></div>
	{:else}
		<form class="card filters" method="GET">
			<label>Supplier<select name="supplier">{#each data.suppliers as supplier (supplier.id)}<option value={supplier.id} selected={supplier.id === data.supplierId}>{supplier.name}</option>{/each}</select></label>
			<label>Name or SKU<input type="search" name="q" value={data.filter.q ?? ''} /></label>
			<label>Category<select name="category"><option value="">All</option>{#each data.result.categories as category (category)}<option selected={category === data.filter.category}>{category}</option>{/each}</select></label>
			<label>Stock<select name="availability"><option value="">Any</option><option value="available" selected={data.filter.availability === 'available'}>Available</option><option value="unavailable" selected={data.filter.availability === 'unavailable'}>Not available</option><option value="unknown" selected={data.filter.availability === 'unknown'}>Unknown</option></select></label>
			<label>Ships to<select name="country"><option value="">Anywhere</option>{#each data.countries as country (country.code)}<option value={country.code} selected={country.code === data.filter.country}>{country.name}</option>{/each}</select></label>
			<label>In your shop<select name="imported"><option value="">Both</option><option value="no" selected={data.filter.imported === 'no'}>Not yet</option><option value="yes" selected={data.filter.imported === 'yes'}>Already</option></select></label>
			<button class="btn">Show</button>
		</form>

		<form class="card stack" method="POST" action="?/drafts" use:enhance>
			<p class="muted">{data.result.total} {data.result.total === 1 ? 'product' : 'products'}. Open one to choose single variants, or tick several to take all their variants.</p>
			<div class="scroll">
				<table>
					<thead><tr><th></th><th>Product</th><th>Category</th><th class="r">Available</th><th class="r">Cost</th><th class="r">Suggested price</th><th>Checked</th><th>In your shop</th></tr></thead>
					<tbody>
						{#each data.result.rows as item (item.id)}
							<tr class:picked={picked.includes(item.id)}>
								<td><input type="checkbox" name="item" value={item.id} bind:group={picked} aria-label="Choose {item.title}" /></td>
								<td><a href="{BASE}/products/add/{item.id}">{item.title}</a><br /><span class="faint">{item.external_id}{item.print_provider ? `, made by ${item.print_provider}` : ''}{item.kind === 'blank' ? ', blank without a print' : ''}</span>{#if item.kind !== 'blank' && item.without_design > 0}<br /><span class="warn">{item.without_design} without a print file</span>{/if}</td>
								<td>{item.category}</td>
								<td class="r num">{item.available} of {item.variants}</td>
								<td class="r num">{cost(item.cost_from, item.cost_to, item.currency)}</td>
								<td class="r num muted">{item.retail_from === null ? 'none' : `from ${formatMoney(item.retail_from, item.currency)}`}</td>
								<td class="num muted">{showTime(item.checked_at)}</td>
								<td>{#if item.product_id}<a href="{BASE}/products/{item.product_id}">Open</a> <State state={item.product_state ?? 'draft'} />{:else}<span class="muted">No</span>{/if}</td>
							</tr>
						{:else}<tr><td colspan="8" class="muted">Nothing matches.</td></tr>{/each}
					</tbody>
				</table>
			</div>
			<div class="row between">
				<button class="btn primary">Save as private drafts</button>
				{#if data.result.pages > 1}
					<div class="row">
						{#if data.result.page > 1}<a class="btn small" href={toPage(data.result.page - 1)}>Back</a>{/if}
						<span class="muted">Page {data.result.page} of {data.result.pages}</span>
						{#if data.result.page < data.result.pages}<a class="btn small" href={toPage(data.result.page + 1)}>Next</a>{/if}
					</div>
				{/if}
			</div>
		</form>
	{/if}
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: 0.75rem;
		align-items: end;
	}
</style>
