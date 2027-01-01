<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { onMount } from 'svelte';
	import { invalidateAll } from '$app/navigation';
	import { countryName } from '$lib/shared/merch/countries';
	import { formatMoney } from '$lib/shared/merch/money';
	import { showDate } from '$lib/shared/merch/labels';

	let { data } = $props();
	let order = $derived(data.order);
	let paid = $derived(!['pending', 'failed', 'expired'].includes(order.paymentState));
	const STEPS = ['Paid', 'Being made', 'On its way', 'Delivered'];
	const step = (state: string) => (state === 'delivered' ? 4 : state === 'shipped' || state === 'partly_shipped' ? 3 : state === 'in_production' || state === 'submitted' ? 2 : 1);
	/** What the shop does inside is not the customer's problem. "Needs attention" reads as "being made". */
	const words: Record<string, string> = {
		ready: 'We have your order and will pass it on to production.', submitting: 'We have your order and will pass it on to production.', submitted: 'Production has your order.', in_production: 'Your items are being made.',
		partly_shipped: 'A part is on its way. The rest follows.', shipped: 'On its way to you.', delivered: 'Delivered.', cancelled: 'This package was cancelled.', attention: 'We are looking into this package and will write to you if you have to do something.'
	};
	const PARCEL: Record<string, string> = { shipped: 'on its way', delayed: 'delayed', delivered: 'delivered', returned: 'coming back to us', lost: 'lost' };

	onMount(() => {
		// The payment service's message can arrive a moment after the customer.
		if (order.paymentState !== 'pending') return;
		let tries = 0;
		const timer = setInterval(() => {
			if (order.paymentState !== 'pending' || ++tries > 20) clearInterval(timer);
			else void invalidateAll();
		}, 3000);
		return () => clearInterval(timer);
	});
</script>

<div class="stack">
	<div class="stack tight">
		<h1>{paid ? (order.packages.every((pack) => pack.state === 'delivered') ? 'It arrived' : 'Thank you') : order.paymentState === 'pending' ? 'Waiting for your payment' : 'Not paid'}</h1>
		<p>Order <b>{order.number}</b>, {showDate(order.createdAt)}, to {order.to.city}, {countryName(order.to.country)}</p>
	</div>
	{#if order.paymentState === 'pending'}<p class="note" role="status">The payment is not confirmed yet. This page looks again by itself. If you did not pay, <a href="/checkout/review">go back to the checkout</a>.</p>
	{:else if !paid}<p class="note" role="status">You were not charged. <a href="/cart">Back to the cart</a></p>{/if}
	{#if order.refunded > 0}<p class="note" role="status">We sent {formatMoney(order.refunded, order.currency)} back to your card. It can take up to ten days to show up.</p>{/if}

	<div class="two">
		<div class="stack">
			{#each order.packages as pack (pack.position)}
				<section class="panel stack">
					<h2>Package {pack.position}{order.packages.length > 1 ? ` of ${order.packages.length}` : ''}</h2>
					{#if paid}
						{#if pack.state !== 'cancelled'}<ol>{#each STEPS as label, index (label)}<li class:done={step(pack.state) > index} aria-current={step(pack.state) === index + 1 ? 'step' : undefined}>{label}</li>{/each}</ol>{/if}
						<p>{words[pack.state] ?? ''} {#if !['delivered', 'cancelled', 'attention'].includes(pack.state) && pack.from && pack.to}Expected between {showDate(pack.from)} and {showDate(pack.to)}.{/if}</p>
					{/if}
					{#each pack.shipments as shipment (shipment.number)}
						<p class="track">{shipment.carrier}, {PARCEL[shipment.state]}: {#if shipment.url}<a href={shipment.url} rel="noreferrer noopener" target="_blank">Track {shipment.number}</a>{:else}{shipment.number}{/if}</p>
					{/each}
					{#each pack.lines as line (line.title + line.color + line.size)}
						<div class="item">{#if line.image}<img class="shot" src="/media/{line.image}" alt="" />{/if}<p>{line.title}<br /><span class="muted">{line.color}, {line.size}</span></p><p class="num">{line.quantity} x {formatMoney(line.price, order.currency)}</p></div>
					{/each}
				</section>
			{/each}
		</div>
		<aside class="panel stack">
			<dl class="sum"><dt>Items</dt><dd>{formatMoney(order.items, order.currency)}</dd><dt>Shipping</dt><dd>{formatMoney(order.shipping, order.currency)}</dd><dt>Tax{order.taxIncluded ? ', in the prices' : ''}</dt><dd>{formatMoney(order.tax, order.currency)}</dd><dt class="total">{paid ? 'You paid' : 'Total'}</dt><dd class="total">{formatMoney(order.total, order.currency)}</dd></dl>
			<div class="stack tight"><h2>Something wrong?</h2><p>{#if data.supportEmail}Write to <a href="mailto:{data.supportEmail}">{data.supportEmail}</a> and name order {order.number}.{:else}<a href="/contact">Contact us</a> and name order {order.number}.{/if}</p><p><a href="/returns">Damaged, misprinted or lost</a></p></div>
			<p class="muted">Keep this link. It is the only way to see the order, and it works for 180 days.</p>
		</aside>
	</div>
</div>

<style>
	ol {
		display: grid;
		grid-template-columns: repeat(4, 1fr);
		gap: 0.35rem;
		list-style: none;
		margin: 0;
		padding: 0;
		font-size: 0.86rem;
	}
	li {
		padding-top: 0.5rem;
		border-top: 8px solid var(--line);
		color: var(--soft);
	}
	li.done {
		border-color: var(--pink);
		color: var(--ink);
		font-weight: 600;
	}
	.track {
		padding: 0.7rem 1rem;
		border-radius: 12px;
		background: var(--ground);
	}
	.item {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 0.9rem;
		align-items: center;
	}
</style>
