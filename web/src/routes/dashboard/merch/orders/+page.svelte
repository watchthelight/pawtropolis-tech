<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { page } from '$app/stores';
	import State from '$lib/components/merch/State.svelte';
	import { countryName } from '$lib/shared/merch/countries';
	import { formatMoney } from '$lib/shared/merch/money';
	import { showTime, stateLabel } from '$lib/shared/merch/labels';

	let { data } = $props();
	const FILTERS = [['', 'Paid'], ['open', 'To do'], ['hold', 'On hold'], ['ready', stateLabel('ready')], ['attention', stateLabel('attention')], ['submitted', stateLabel('submitted')], ['in_production', stateLabel('in_production')], ['shipped', stateLabel('shipped')], ['late', 'Late'], ['unbilled', 'Bill missing'], ['refunded', 'Refunds'], ['refund_open', 'Refund not confirmed'], ['unpaid', 'Not paid'], ['all', 'All']] as const;
	const to = (change: Record<string, string>) => {
		const query = new URLSearchParams($page.url.searchParams);
		for (const [key, value] of Object.entries(change)) value ? query.set(key, value) : query.delete(key);
		return `?${query}`;
	};
</script>

<div class="stack">
	<h1>Orders</h1>
	<div class="row between">
		<nav class="row" aria-label="Filter">{#each FILTERS as [key, label] (key)}<a class="btn small" class:primary={data.state === key} aria-current={data.state === key ? 'true' : undefined} href={to({ state: key, page: '' })}>{label}</a>{/each}</nav>
		<form method="GET" class="row"><input type="hidden" name="state" value={data.state || 'all'} /><input type="search" name="q" value={data.q} placeholder="Number or e-mail" aria-label="Order number or e-mail" />
			<select name="supplier" aria-label="Supplier"><option value="">All suppliers</option>{#each data.suppliers as supplier (supplier.id)}<option value={supplier.id} selected={supplier.id === data.supplierId}>{supplier.name}</option>{/each}</select>
			<select name="country" aria-label="Country"><option value="">All countries</option>{#each data.countries as code (code)}<option value={code} selected={code === data.country}>{countryName(code)}</option>{/each}</select>
			<button class="btn small">Show</button></form>
	</div>
	<div class="card scroll">
		<table>
			<thead><tr><th>Order</th><th>When</th><th>To</th><th class="r">Total</th><th>Payment</th><th>Delivery</th><th>Packages</th></tr></thead>
			<tbody>
				{#each data.rows as order (order.id)}
					<tr>
						<td><a href="/dashboard/merch/orders/{order.id}">{order.number}</a></td>
						<td class="num">{showTime(order.createdAt)}</td>
						<td>{countryName(order.country)}</td>
						<td class="r num">{formatMoney(order.total)}</td>
						<td><State state={order.paymentState} />{#if order.held}<br /><span class="bad">On hold</span>{/if}</td>
						<td><State state={order.fulfillment} /></td>
						<td class="muted">{#each order.packages as pack, i (i)}{pack.supplier}: {stateLabel(pack.state)}<br />{/each}</td>
					</tr>
				{:else}<tr><td colspan="7" class="muted">No order matches.</td></tr>{/each}
			</tbody>
		</table>
	</div>
	{#if data.pages > 1}
		<div class="row">{#if data.page > 1}<a class="btn small" href={to({ page: String(data.page - 1) })}>Back</a>{/if}<span class="muted">Page {data.page} of {data.pages}</span>{#if data.page < data.pages}<a class="btn small" href={to({ page: String(data.page + 1) })}>Next</a>{/if}</div>
	{/if}
</div>
