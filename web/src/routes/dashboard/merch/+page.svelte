<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import State from '$lib/components/merch/State.svelte';
	import { countryName } from '$lib/shared/merch/countries';
	import { formatMoney, percentText } from '$lib/shared/merch/money';
	import { showTime } from '$lib/shared/merch/labels';
	import { ArrowRight, PackagePlus } from 'lucide-svelte';

	let { data } = $props();
	const BASE = '/dashboard/merch';
</script>

<div class="stack">
	<div class="row between">
		<h1>Merch</h1>
		<a class="btn primary" href="{BASE}/products/add"><PackagePlus size={16} /> Add from supplier</a>
	</div>

	<div class="cols">
		<div class="card">
			<p class="muted">Net sales, last 30 days</p>
			<p class="big">{formatMoney(data.totals.netSales)}</p>
			<p class="faint">{data.totals.orders} {data.totals.orders === 1 ? 'order' : 'orders'}, {data.totals.units} {data.totals.units === 1 ? 'item' : 'items'}</p>
		</div>
		<div class="card">
			<p class="muted">Left after all costs of the orders</p>
			<p class="big" class:bad={data.totals.contribution < 0}>{formatMoney(data.totals.contribution)}</p>
			<p class="faint">{data.totals.margin === null ? 'No margin without sales' : `${percentText(data.totals.margin)}% of net sales`}</p>
		</div>
		<div class="card">
			<p class="muted">Suppliers will still bill</p>
			<p class="big">{formatMoney(data.owed)}</p>
			<p class="faint">{formatMoney(data.pending)} waits at the payment service</p>
		</div>
	</div>

	<div class="split">
		<section class="card stack">
			<h2>To do</h2>
			{#if data.tasks.length === 0}
				<p class="muted">Nothing waits for you.</p>
			{:else}
				<ul class="plain">
					{#each data.tasks as task (task.text)}
						<li>
							<a class="task {task.tone}" href={task.href}><span>{task.text}</span><ArrowRight size={15} /></a>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
		<section class="card stack">
			<h2>Latest orders</h2>
			{#if data.orders.length === 0}
				<p class="muted">No order yet. Publish a product, then buy it in the test shop to see one here.</p>
			{:else}
				<ul class="plain">
					{#each data.orders as order (order.id)}
						<li class="row between">
							<span><a href="{BASE}/orders/{order.id}">{order.number}</a><br /><span class="faint">{countryName(order.country)}, {showTime(order.createdAt)}</span></span>
							<span class="num">{formatMoney(order.total)}<br /><State state={order.held ? 'attention' : (order.packages[0]?.state ?? 'pending')} /></span>
						</li>
					{/each}
				</ul>
			{/if}
		</section>
	</div>
</div>

<style>
	:global(.merch) a.task {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 1rem;
		padding: 0.6rem 0.75rem;
		border: 1px solid var(--line);
		border-left: 4px solid var(--info);
		border-radius: var(--radius-sm);
		color: var(--ink);
		text-decoration: none;
		transition: var(--motion-hover);
	}
	:global(.merch) a.task:hover {
		transform: translateX(2px);
		border-color: var(--line-strong);
	}
	:global(.merch) a.task.danger {
		border-left-color: var(--danger);
	}
	:global(.merch) a.task.warn {
		border-left-color: var(--warn);
		color: var(--ink);
	}
</style>
