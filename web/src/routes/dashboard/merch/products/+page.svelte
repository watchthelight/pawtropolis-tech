<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import State from '$lib/components/merch/State.svelte';
	import { formatMoney } from '$lib/shared/merch/money';
	import { showDate } from '$lib/shared/merch/labels';
	import { Brush, PackagePlus } from 'lucide-svelte';

	let { data } = $props();
	const BASE = '/dashboard/merch';
	const price = (from: number | null, to: number | null) => (from === null || to === null ? 'No price' : from === to ? formatMoney(from) : `${formatMoney(from)} to ${formatMoney(to)}`);
</script>

<div class="stack">
	<div class="row between">
		<h1>Products</h1>
		<div class="row">
			<a class="btn" href="{BASE}/products/artwork"><Brush size={16} /> Artwork</a>
			<a class="btn primary" href="{BASE}/products/add"><PackagePlus size={16} /> Add from supplier</a>
		</div>
	</div>
	{#if data.products.length === 0}
		<div class="card stack">
			<h2>The shop is empty</h2>
			<p class="muted">Pick items from a supplier's catalog. Each one starts as a private draft that only you can see.</p>
		</div>
	{:else}
		<div class="card scroll">
			<table>
				<thead><tr><th></th><th>Product</th><th>State</th><th>Supplier</th><th class="r">Variants</th><th class="r">Price</th><th>Changed</th></tr></thead>
				<tbody>
					{#each data.products as product (product.id)}
						<tr>
							<td>{#if product.image}<img class="thumb" src="{BASE}/media/{product.image}" alt="" loading="lazy" />{:else}<span class="thumb"></span>{/if}</td>
							<td><a href="{BASE}/products/{product.id}">{product.title}</a></td>
							<td><State state={product.state} /></td>
							<td>{product.supplier}</td>
							<td class="r num">{product.variants}{#if product.blocked}<br /><span class="warn">{product.blocked} not sellable</span>{/if}{#if product.underFloor}<br /><span class="bad">{product.underFloor} under the margin floor</span>{/if}</td>
							<td class="r num">{price(product.priceFrom, product.priceTo)}</td>
							<td class="num muted">{showDate(product.updatedAt)}</td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>
