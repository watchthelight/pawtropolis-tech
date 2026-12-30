<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { page } from '$app/stores';
	import Notice from '$lib/components/merch/Notice.svelte';
	import State from '$lib/components/merch/State.svelte';
	import TrendChart from '$lib/components/merch/TrendChart.svelte';
	import { countryName } from '$lib/shared/merch/countries';
	import { formatMoney, percentText } from '$lib/shared/merch/money';
	import { showDate, showTime } from '$lib/shared/merch/labels';
	import { shiftDay } from '$lib/shared/merch/days';
	import { Download } from 'lucide-svelte';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	let t = $derived(data.report.totals);
	let old = $derived(data.previous);
	const margin = (value: number | null) => (value === null ? 'N/A' : `${percentText(value, 1)}%`);
	const change = (now: number, before: number) => (before === 0 ? (now === 0 ? 'same as before' : 'nothing before') : `${now >= before ? '+' : ''}${(((now - before) / Math.abs(before)) * 100).toFixed(0)}% to before`);
	const to = (key: string, value: string | number) => {
		const query = new URLSearchParams($page.url.searchParams);
		query.set(key, String(value));
		return `?${query}`;
	};
	let small = $derived([
		['Orders', String(t.orders), change(t.orders, old.orders)],
		['Items sold', String(t.units), change(t.units, old.units)],
		['Average order', t.averageOrder === null ? 'N/A' : formatMoney(t.averageOrder), ''],
		['Refunds, tax included', formatMoney(t.refunds), ''],
		['Tax you hold', formatMoney(t.taxHeld), 'not your money'],
		['Card fees', formatMoney(t.fees), ''],
		['Shipping collected', formatMoney(t.shippingCollected), `${formatMoney(t.shippingPaid)} paid`],
		['Suppliers will still bill', formatMoney(data.report.openSupplierCosts), 'for these orders']
	]);
	let low = $derived(data.report.products.filter((row) => row.margin !== null && row.margin < data.marginFloorPpm));
	let ranges = $derived([7, 30, 90, 365].map((days) => [days, shiftDay(data.to, 1 - days)] as const));
</script>

{#snippet group(title: string, rows: typeof data.report.products, name: (label: string) => string, link: (row: { key: string; label: string }) => string)}
	<section class="card stack tight">
		<h2>{title}</h2>
		<div class="scroll"><table>
			<thead><tr><th></th><th class="r">Items</th><th class="r">Net sales</th><th class="r">You keep</th><th class="r">Margin</th></tr></thead>
			<tbody>{#each rows as row (row.key)}<tr><td><a href={link(row)}>{name(row.label)}</a></td><td class="r num">{row.units}</td><td class="r num">{formatMoney(row.netSales)}</td><td class="r num" class:bad={row.contribution < 0}>{formatMoney(row.contribution)}</td><td class="r num" class:warn={row.margin !== null && row.margin < data.marginFloorPpm}>{margin(row.margin)}</td></tr>{:else}<tr><td colspan="5" class="muted">Nothing in this time</td></tr>{/each}</tbody>
		</table></div>
	</section>
{/snippet}

<div class="stack">
	<div class="row between">
		<h1>Earnings</h1>
		<a class="btn small" href="{BASE}/earnings/export{$page.url.search}" data-sveltekit-reload><Download size={14} /> Save as CSV</a>
	</div>
	<Notice {form} />
	<form class="card stack tight" method="GET">
		<div class="filters">
			<label>From<input type="date" name="from" value={data.from} /></label><label>To<input type="date" name="to" value={data.to} /></label>
			<label>Count by<select name="basis"><option value="order">day of the order</option><option value="activity" selected={data.filter.basis === 'activity'}>day of the booking</option></select></label>
			<label>Supplier<select name="supplier"><option value="">All</option>{#each data.suppliers as s (s.id)}<option value={s.id} selected={s.id === data.filter.supplierId}>{s.name}</option>{/each}</select></label>
			<label>Country<select name="country"><option value="">All</option>{#each [...new Set([...data.report.countries.map((c) => c.key), ...(data.filter.country ? [data.filter.country] : [])])] as code (code)}<option value={code} selected={code === data.filter.country}>{countryName(code)}</option>{/each}</select></label>
			<label>Product<select name="product"><option value="">All</option>{#each data.products as p (p.id)}<option value={p.id} selected={p.id === data.filter.productId}>{p.title}</option>{/each}</select></label>
			<label>Variant<select name="variant"><option value="">All</option>{#each data.variants.filter((v) => !data.filter.productId || v.productId === data.filter.productId) as v (v.id)}<option value={v.id} selected={v.id === data.filter.variantId}>{v.sku}</option>{/each}</select></label>
			<label>Costs<select name="status"><option value="">All</option>{#each [['estimated', 'Estimated'], ['partly', 'Partly confirmed'], ['final', 'Final']] as [key, label] (key)}<option value={key} selected={key === data.filter.status}>{label}</option>{/each}</select></label>
		</div>
		<div class="row"><button class="btn small primary">Show</button>{#each ranges as [days, first] (days)}<a class="btn small" href="?from={first}&to={data.to}">{days} days</a>{/each}<span class="faint">Days in {data.timeZone}. Compared with the {data.report.days.length ? 'same length' : 'time'} right before.</span></div>
	</form>

	<div class="cols">
		<div class="card"><p class="muted">Net sales</p><p class="big">{formatMoney(t.netSales)}</p><p class="faint">{change(t.netSales, old.netSales)}</p></div>
		<div class="card"><p class="muted">You keep</p><p class="big" class:bad={t.contribution < 0}>{formatMoney(t.contribution)}</p><p class="faint">{change(t.contribution, old.contribution)}, after all costs of the orders</p></div>
		<div class="card"><p class="muted">Margin</p><p class="big">{margin(t.margin)}</p><p class="faint">{margin(old.margin)} before</p></div>
		<div class="card"><p class="muted">Left after expenses</p><p class="big" class:bad={t.operating < 0}>{formatMoney(t.operating)}</p><p class="faint">{formatMoney(t.overhead)} expenses in this time</p></div>
	</div>
	{#if low.length > 0}<p class="notice warn">Under the margin floor of {percentText(data.marginFloorPpm, 1)}%: {low.map((row) => row.label).join(', ')}. <a href="{BASE}/pricing">Look at the prices</a></p>{/if}

	<section class="card stack"><h2>Over time</h2><TrendChart days={data.report.days} from={data.from} to={data.to} /></section>

	<div class="facts">{#each small as [label, value, note] (label)}<div><p class="muted">{label}</p><p class="value">{value}</p><p class="faint">{note}</p></div>{/each}</div>

	<div class="cols wide">
		{@render group('Products', data.report.products, (label) => label, (row) => to('product', row.key))}
		{@render group('Countries', data.report.countries, countryName, (row) => to('country', row.key))}
		{@render group('Suppliers', data.report.suppliers, (label) => label, (row) => to('supplier', row.key))}
		{@render group('Variants', data.report.variants, (label) => label, (row) => to('variant', row.key))}
	</div>

	<section class="card stack tight">
		<h2>Orders behind these numbers</h2>
		<div class="scroll"><table>
			<thead><tr><th>Order</th><th>Paid</th><th>To</th><th class="r">Net sales</th><th class="r">Costs</th><th class="r">You keep</th><th class="r">Margin</th><th>Costs are</th></tr></thead>
			<tbody>{#each data.report.orders as order (order.key)}<tr><td><a href="{BASE}/orders/{order.orderId}">{order.label}</a></td><td class="num">{showDate(order.paidAt)}</td><td>{countryName(order.country)}</td><td class="r num">{formatMoney(order.netSales)}</td><td class="r num">{formatMoney(order.variableCosts)}</td><td class="r num" class:bad={order.contribution < 0}>{formatMoney(order.contribution)}</td><td class="r num">{margin(order.margin)}</td><td><State state={order.status} /></td></tr>{:else}<tr><td colspan="8" class="muted">No paid order in this time</td></tr>{/each}</tbody>
		</table></div>
	</section>

	<div class="cols wide">
		<section class="card stack tight">
			<h2>Money on the way</h2>
			<dl class="facts"><dt>At the payment service</dt><dd class="num">{formatMoney(data.cash.pending)}</dd><dt>Paid out so far</dt><dd class="num">{formatMoney(data.cash.paidOut)}</dd><dt>Suppliers will bill</dt><dd class="num">{formatMoney(data.cash.owedToSuppliers)}</dd></dl>
			<p class="muted">Have {formatMoney(data.cash.neededNow)} ready: suppliers charge before the payment service pays you. A payout only moves money that is counted above.</p>
			<p class="faint">Last confirmed cost or fee: {showTime(data.cash.lastReconciled)}. For all time, without the filters.</p>
			{#each data.payouts as payout (payout.id)}<p class="muted">{showDate(payout.arrives_at)}: {formatMoney(payout.amount, payout.currency)}, {payout.state}</p>{/each}
		</section>
		<section class="card stack tight">
			<h2>Expenses</h2>
			{#each data.expenses as expense (expense.id)}
				<form class="row between" class:void={expense.voided_at !== null} method="POST" action="?/void" use:enhance><input type="hidden" name="id" value={expense.id} /><span>{expense.category}, {showDate(expense.spent_at)}<br /><span class="faint">{expense.note}{expense.receipt_ref ? `, ${expense.receipt_ref}` : ''}</span></span><span class="row num">{formatMoney(expense.amount)}{#if expense.voided_at === null}<button class="btn small">Undo</button>{/if}</span></form>
			{:else}<p class="muted">None in this time.</p>{/each}
			<details><summary>Add an expense</summary>
				<form class="stack tight" method="POST" action="?/expense" use:enhance>
					<div class="cols"><label>Day<input type="date" name="day" value={data.to} required /></label><label>For<select name="category">{#each ['Samples', 'Software', 'Advertising', 'Design', 'Fees', 'Other'] as c (c)}<option>{c}</option>{/each}</select></label><label>Amount, USD<input name="amount" inputmode="decimal" required /></label></div>
					<div class="cols"><label>Note<input name="note" /></label><label>Receipt<input name="receipt" /></label></div>
					<p class="faint">Only what belongs to no single order. Order costs go into the order.</p><div><button class="btn small">Save</button></div>
				</form>
			</details>
		</section>
	</div>
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
		gap: 0.6rem;
	}
	.facts {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 1px;
		background: var(--line);
		border: 1px solid var(--line);
	}
	.facts div {
		background: var(--surface);
		padding: 0.75rem 1rem;
	}
	.value {
		font-size: 1.1rem;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
	}
	.wide {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 26rem), 1fr));
	}
	.void {
		opacity: 0.5;
		text-decoration: line-through;
	}
	@media (max-width: 800px) {
		.facts {
			grid-template-columns: repeat(2, 1fr);
		}
	}
</style>
