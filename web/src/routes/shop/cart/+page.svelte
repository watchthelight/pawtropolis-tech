<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { formatMoney } from '$lib/shared/merch/money';
	import { showDate } from '$lib/shared/merch/labels';

	let { data } = $props();
	let query = $derived(data.country ? `&country=${data.country}` : '');
	let gone = $derived(data.lines.filter((line) => !line.sellable));
	let changed = $derived(data.lines.filter((line) => line.sellable && line.priceChanged));
	let stuck = $derived(data.packages.some((pack) => pack.problem));
	let shipping = $derived(data.packages.length === 0 || stuck ? null : data.packages.reduce((sum, pack) => sum + pack.options[0]!.charge, 0));
	const name = (id: number) => {
		const line = data.lines.find((entry) => entry.variantId === id);
		return line ? `${line.title}, ${line.color} ${line.size}` : '';
	};
</script>

<div class="stack">
	<h1>Your cart</h1>
	{#if data.lines.length === 0}
		<div class="panel stack"><p>There is nothing in it yet.</p><div><a class="button main" href="/">See the shop</a></div></div>
	{:else}
		{#if gone.length > 0}<p class="note bad" role="alert">Not available any more: {gone.map((line) => `${line.title}, ${line.color} ${line.size}`).join('; ')}. Remove it to go on.</p>{/if}
		{#if changed.length > 0}
			<form class="note row between" method="POST" action="?/accept"><p>{#each changed as line (line.variantId)}{line.title}, {line.color} {line.size} was {formatMoney(line.seenPrice)} and is {formatMoney(line.price)} now. {/each}</p><button class="button small">Use the new price</button></form>
		{/if}
		<div class="two">
			<ul class="stack">
				{#each data.lines as line (line.variantId)}
					<li class="panel line" class:gone={!line.sellable}>
						{#if line.image}<img class="shot" src="/media/{line.image}" alt="" />{:else}<span class="shot"></span>{/if}
						<div><h2><a href="/products/{line.slug}?color={encodeURIComponent(line.color)}">{line.title}</a></h2><p class="muted">{line.color}, {line.size}</p><p class="num">{formatMoney(line.price)} each</p></div>
						<form method="POST" action="?/quantity{query}" class="row">
							<input type="hidden" name="variant" value={line.variantId} />
							<select name="quantity" aria-label="Quantity of {line.title}, {line.color} {line.size}" onchange={(event) => event.currentTarget.form?.requestSubmit()}>{#each Array.from({ length: data.maxQuantity }, (_, i) => i + 1) as n (n)}<option selected={n === line.quantity}>{n}</option>{/each}</select>
							<noscript><button class="button small">Change</button></noscript>
							<button class="link" name="remove" value="1" aria-label="Remove {line.title}, {line.color} {line.size}">Remove</button>
						</form>
						<p class="total num">{line.sellable ? formatMoney(line.price * line.quantity) : ''}</p>
					</li>
				{/each}
			</ul>
			<aside class="panel stack">
				<form method="GET" class="stack tight" data-sveltekit-noscroll data-sveltekit-keepfocus>
					<label>Ship to<select name="country" onchange={(event) => event.currentTarget.form?.requestSubmit()}><option value="">Choose a country</option>{#each data.countries as country (country.code)}<option value={country.code} selected={country.code === data.country}>{country.name}</option>{/each}</select></label>
					<noscript><button class="button small">Show shipping</button></noscript>
				</form>
				{#each data.packages as pack, index (index)}
					<div class="pack">
						<h3>Package {index + 1} of {data.packages.length}</h3>
						<p class="muted">{pack.items.map((item) => `${item.quantity} x ${name(item.variantId)}`).join('; ')}</p>
						{#if pack.problem}<p class="error">{pack.problem}.</p>{:else}<p>{formatMoney(pack.options[0]!.charge)}, there between {showDate(pack.options[0]!.from)} and {showDate(pack.options[0]!.to)}</p>{/if}
					</div>
				{/each}
				{#if data.packages.length > 1}<p class="muted">Your items are made in different places, so they come in {data.packages.length} packages.</p>{/if}
				<dl class="sum">
					<dt>Items</dt><dd>{formatMoney(data.subtotal)}</dd>
					<dt>Shipping, estimate</dt><dd>{shipping === null ? 'Choose a country' : formatMoney(shipping)}</dd>
					<dt class="total">Before tax</dt><dd class="total">{formatMoney(data.subtotal + (shipping ?? 0))}</dd>
				</dl>
				<p class="muted">You see tax and the exact total before you pay.</p>
				{#if gone.length > 0 || changed.length > 0}<button class="button main" disabled>Check the cart first</button>
				{:else}<a class="button main" href="/checkout{data.country ? `?country=${data.country}` : ''}">Go to checkout</a>{/if}
			</aside>
		</div>
	{/if}
</div>

<style>
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}
	.line {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto 5.5rem;
		gap: 1rem;
		align-items: center;
	}
	.line h2 {
		font-size: 1.15rem;
	}
	.line select {
		width: 4.75rem;
	}
	.line .total {
		text-align: right;
		font-weight: 700;
	}
	.gone {
		background: #eef2f6;
	}
	.pack {
		border-top: 1px solid var(--line);
		padding-top: 0.8rem;
	}
	@media (max-width: 640px) {
		.line {
			grid-template-columns: 5rem minmax(0, 1fr) auto;
		}
		.line > div {
			grid-column: 2 / -1;
		}
		.line form {
			grid-column: 1 / 3;
		}
		.line .total {
			align-self: center;
		}
	}
</style>
