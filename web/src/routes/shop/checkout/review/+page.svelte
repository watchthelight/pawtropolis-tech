<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { countryName } from '$lib/shared/merch/countries';
	import { formatMoney } from '$lib/shared/merch/money';
	import { showDate } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	let paying = $state(false);
	const line = (id: number) => data.lines.find((entry) => entry.variantId === id)!;
	let importCharges = $derived(data.packages.some((pack) => pack.options.find((option) => option.method === pack.chosen)?.duties === 'recipient'));
	let prepaid = $derived(data.packages.length > 0 && data.packages.every((pack) => pack.options.find((option) => option.method === pack.chosen)?.duties === 'prepaid'));
</script>

<div class="stack">
	<h1>Check and pay</h1>
	{#if data.cancelled}<p class="note" role="status">You were not charged. Your order is still here.</p>{/if}
	{#if data.changed}<p class="note" role="status">Something changed since you were here. This is the new total.</p>{/if}
	{#if form?.message}<p class="note bad" role="alert">{form.message}</p>{/if}
	<div class="two">
		<form id="methods" class="stack" method="POST" action="?/methods">
			{#each data.packages as pack, index (index)}
				<section class="panel stack">
					<h2>Package {index + 1}{data.packages.length > 1 ? ` of ${data.packages.length}` : ''}</h2>
					{#each pack.items as item (item.variantId)}
						{@const entry = line(item.variantId)}
						<div class="item">{#if entry.image}<img class="shot" src="/media/{entry.image}" alt="" />{/if}<p>{entry.title}<br /><span class="muted">{entry.color}, {entry.size}</span></p><p class="num">{entry.quantity} x {formatMoney(entry.unitPrice)}</p></div>
					{/each}
					<fieldset><legend>Shipping</legend>
						{#each pack.options as option (option.method)}
							<label class="way"><input type="radio" name="method{index}" value={option.method} checked={option.method === pack.chosen} onchange={(event) => event.currentTarget.form?.requestSubmit()} /><span>{option.label}{option.tracked ? '' : ', without tracking'}<br /><span class="muted">There between {showDate(option.from)} and {showDate(option.to)}</span></span><span class="num">{formatMoney(option.charge)}</span></label>
						{/each}
					</fieldset>
					<noscript><button class="button small">Use these methods</button></noscript>
				</section>
			{/each}
		</form>
		<aside class="stack">
			<section class="panel stack">
				<div class="stack tight"><h2>Ship to</h2><address>{data.address.name}<br />{data.address.line1}{#if data.address.line2}<br />{data.address.line2}{/if}<br />{data.address.city}{data.address.region ? `, ${data.address.region}` : ''} {data.address.postcode}<br />{countryName(data.address.country)}</address><p class="muted">{data.email}</p><p><a href="/checkout">Change</a></p></div>
				<dl class="sum">
					<dt>Items</dt><dd>{formatMoney(data.merchandise)}</dd><dt>Shipping</dt><dd>{formatMoney(data.shipping)}</dd>
					{#if data.taxMode === 'added'}<dt>Tax</dt><dd>{formatMoney(data.tax)}</dd>{/if}
					<dt class="total">You pay</dt><dd class="total">{formatMoney(data.total)}</dd>
				</dl>
				{#if data.taxMode === 'included'}<p class="muted">{formatMoney(data.tax)} of it is tax.</p>{/if}
				<p class="muted">In US dollars. Your bank sets the exchange rate for another currency.</p>
				{#if importCharges}<p class="note">{countryName(data.address.country)} may ask you for import charges on delivery. They are not part of this total, and we do not get them.</p>
				{:else if prepaid}<p class="muted">Import charges are paid already. Nothing is due on delivery.</p>{/if}
				<form method="POST" action="?/pay" onsubmit={(event) => { if (paying) event.preventDefault(); paying = true; }}><input type="hidden" name="offer" value={data.offer} /><button class="button main wide" disabled={!data.open} aria-disabled={paying}>{paying ? 'One moment' : `Pay ${formatMoney(data.total)}`}</button></form>
				<p class="muted">By paying you accept the <a href="/terms">terms</a>. <a href="/returns">Returns</a></p>
			</section>
		</aside>
	</div>
</div>

<style>
	.item {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		gap: 0.9rem;
		align-items: center;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
		display: grid;
		gap: 0.5rem;
	}
	legend {
		font-weight: 600;
		margin-bottom: 0.5rem;
		padding: 0;
	}
	.way {
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: 0.8rem;
		padding: 0.7rem 0.9rem;
		border: 2px solid var(--line);
		border-radius: 12px;
		font-weight: 400;
		font-size: 1rem;
		cursor: pointer;
	}
	.way:has(:checked) {
		border-color: var(--ink);
		background: var(--ground);
	}
	.way input {
		width: 1.2rem;
		height: 1.2rem;
		accent-color: var(--pink);
	}
	address {
		font-style: normal;
	}
	.wide {
		width: 100%;
	}
</style>
