<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<!-- What one order earns. It reads a variant and never saves anything by itself. -->
<script lang="ts">
	import { lowestScenarioPrice, sellAt, type Scenario } from '$lib/shared/merch/calculator';
	import { countryName } from '$lib/shared/merch/countries';
	import { amountText, formatMoney, parseAmount, parsePercent, percentText } from '$lib/shared/merch/money';
	import type { LaneCost, PricingRow } from '$lib/server/merch/pricing';

	let { row, start, lanes, rules, onuse }: {
		row: PricingRow;
		/** The price in the table, saved or not. Without one it starts at the price for the target margin. */
		start: number | null;
		lanes: LaneCost[];
		rules: { feePpm: number; feeFixed: number; feeForeignPpm: number; packagingCost: number; marginFloorPpm: number; marginTargetPpm: number };
		onuse: (price: number) => void;
	} = $props();

	const text = (cents: number | null) => (cents === null ? '' : amountText(cents));
	/* svelte-ignore state_referenced_locally: the parent makes a new calculator for each variant */
	let f = $state({
		country: '', price: text(start), quantity: 1, discount: '0.00',
		production: text(row.cost), printing: '0.00', shippingPaid: '0.00', shippingCharged: '0.00', duties: '0.00', packaging: text(rules.packagingCost),
		supplierTax: '0.00', tax: '0', taxMode: 'none' as Scenario['taxMode'], taxOnShipping: false,
		fee: percentText(rules.feePpm, 2), feeFixed: text(rules.feeFixed), exchange: '0'
	});

	/** What was typed into the margin field. Empty again as soon as something else moves the result. */
	let wanted = $state<string | null>(null);
	const FAMILIAR = ['US', 'CA'];

	/** The scenario on the left, sent to another country. */
	function sentTo(lane: LaneCost): Scenario {
		const more = scenario.quantity - 1;
		return {
			...scenario, shippingPaid: lane.cost + lane.costExtra * more, shippingCharged: lane.charge + lane.chargeExtra * more, duties: lane.duties,
			taxPpm: lane.taxPpm, taxMode: lane.taxMode, taxOnShipping: lane.taxOnShipping,
			feePpm: rules.feePpm + (lane.country === 'US' ? 0 : rules.feeForeignPpm) + part(f.exchange)
		};
	}
	function follow(margin: string) {
		wanted = margin;
		const reached = complete ? lowestScenarioPrice(scenario, part(margin)) : null;
		if (reached !== null) f.price = amountText(reached);
	}
	function fill() {
		wanted = null;
		const lane = lanes.find((entry) => entry.country === f.country);
		const more = Math.max(0, f.quantity - 1);
		f.shippingPaid = text(lane ? lane.cost + lane.costExtra * more : 0);
		f.shippingCharged = text(lane ? lane.charge + lane.chargeExtra * more : 0);
		f.duties = text(lane?.duties ?? 0);
		f.tax = lane ? percentText(lane.taxPpm, 3) : '0';
		f.taxMode = lane?.taxMode ?? 'none';
		f.taxOnShipping = lane?.taxOnShipping ?? false;
		f.fee = percentText(rules.feePpm + (f.country === '' || f.country === 'US' ? 0 : rules.feeForeignPpm), 2);
	}

	const cents = (value: string) => parseAmount(value.trim() || '0', 'USD') ?? 0;
	const part = (value: string) => parsePercent(value.trim() || '0') ?? 0;
	let scenario = $derived<Scenario>({
		quantity: Math.max(1, Math.floor(f.quantity || 1)), discount: cents(f.discount), shippingCharged: cents(f.shippingCharged), shippingPaid: cents(f.shippingPaid),
		production: f.production.trim() === '' ? null : cents(f.production), printing: f.printing.trim() === '' ? null : cents(f.printing), duties: cents(f.duties),
		packaging: cents(f.packaging), supplierTax: cents(f.supplierTax), taxPpm: part(f.tax), taxMode: f.taxMode, taxOnShipping: f.taxOnShipping,
		feePpm: part(f.fee) + part(f.exchange), feeFixed: cents(f.feeFixed)
	});
	let price = $derived(cents(f.price));
	let result = $derived(sellAt(price, scenario));
	let complete = $derived(result.missing.length === 0);
	let even = $derived(complete ? lowestScenarioPrice(scenario, 0) : null);
	let unreachable = $derived(wanted !== null && complete && lowestScenarioPrice(scenario, part(wanted)) === null);
	let both = $derived(FAMILIAR.flatMap((code) => lanes.filter((lane) => lane.country === code)).map((lane) => ({ country: lane.country, ...sellAt(price, sentTo(lane)) })));
	/* svelte-ignore state_referenced_locally: only the first value counts */
	if (f.price === '' && complete) f.price = text(lowestScenarioPrice(scenario, rules.marginTargetPpm));
	let tone = $derived(result.margin === null || result.contribution < 0 ? 'bad' : result.margin < rules.marginFloorPpm ? 'warn' : 'good');
</script>

<section class="card stack" aria-label="Calculator for {row.sku}">
	<div><h2>Calculator</h2><p class="muted">{row.title}, {row.color} {row.size}</p></div>
	<div class="answer">
		<p><span class="muted">You keep</span><br /><span class="big {tone}">{complete ? '' : 'under '}{formatMoney(result.contribution)}</span></p>
		<p><span class="muted">Margin</span><br /><span class="big {tone}">{result.margin === null ? 'N/A' : `${percentText(result.margin)}%`}</span></p>
	</div>
	{#if !complete}<p class="notice warn">Not known: {result.missing.join(', ')}. The real result is lower.</p>{/if}
	<div class="pair">
		<label>Price per item<input inputmode="decimal" bind:value={f.price} oninput={() => (wanted = null)} /></label>
		<label>Margin, %<input inputmode="decimal" value={wanted ?? (result.margin === null ? '' : percentText(result.margin))} oninput={(event) => follow(event.currentTarget.value)} onblur={() => (wanted = null)} /></label>
	</div>
	<div class="row">
		{#if unreachable}<span class="warn">No price reaches this margin</span>{/if}
		<button type="button" class="btn small primary" disabled={price <= 0} onclick={() => onuse(price)}>Put {formatMoney(price)} in the table</button>
	</div>
	<div class="pair">
		<label>Ships to<select bind:value={f.country} onchange={fill}><option value="">No shipping</option>{#each lanes as lane (lane.country)}<option value={lane.country}>{countryName(lane.country)}</option>{/each}</select></label>
		<label>Items in the order<input type="number" min="1" max="99" bind:value={f.quantity} oninput={fill} /></label>
	</div>
	<dl class="sum">
		<dt>Customer pays</dt><dd>{formatMoney(result.charged)}</dd>
		{#if result.tax}<dt>Tax you pass on</dt><dd>-{formatMoney(result.tax)}</dd>{/if}
		<dt>Net sales</dt><dd>{formatMoney(result.netSales)}</dd>
		<dt>Payment fee</dt><dd>-{formatMoney(result.fee)}</dd>
		<dt>Other costs</dt><dd>-{formatMoney(result.variableCosts - result.fee)}</dd>
		<dt class="total">You keep</dt><dd class="total">{formatMoney(result.contribution)}</dd>
	</dl>
	<p class="muted">Break-even at {even === null ? 'N/A' : formatMoney(even)} per item</p>
	<table>
		<thead><tr><th>Orders like this</th><th class="r">You keep</th></tr></thead>
		<tbody>{#each [1, 10, 50, 100] as count (count)}<tr><td>{count}</td><td class="r num">{formatMoney(result.contribution * count)}</td></tr>{/each}</tbody>
	</table>
	{#if both.length > 0}
		<table>
			<thead><tr><th>Sent to</th>{#each both as side (side.country)}<th class="r">{countryName(side.country)}</th>{/each}</tr></thead>
			<tbody>
				<tr><td>Customer pays</td>{#each both as side (side.country)}<td class="r num">{formatMoney(side.charged)}</td>{/each}</tr>
				<tr><td>You keep</td>{#each both as side (side.country)}<td class="r num" class:bad={side.contribution < 0}>{formatMoney(side.contribution)}</td>{/each}</tr>
				<tr><td>Margin</td>{#each both as side (side.country)}<td class="r num">{side.margin === null ? 'N/A' : `${percentText(side.margin)}%`}</td>{/each}</tr>
			</tbody>
		</table>
	{/if}
	<details>
		<summary>Change the costs</summary>
		<div class="pair">
			<label>Item cost<input inputmode="decimal" bind:value={f.production} /></label>
			<label>Extra printing<input inputmode="decimal" bind:value={f.printing} /></label>
			<label>Shipping you pay<input inputmode="decimal" bind:value={f.shippingPaid} /></label>
			<label>Shipping charged<input inputmode="decimal" bind:value={f.shippingCharged} /></label>
			<label>Discount on the order<input inputmode="decimal" bind:value={f.discount} /></label>
			<label>Packaging<input inputmode="decimal" bind:value={f.packaging} /></label>
			<label>Import duties, per item<input inputmode="decimal" bind:value={f.duties} /></label>
			<label>Tax the supplier adds<input inputmode="decimal" bind:value={f.supplierTax} /></label>
			<label>Sales tax, %<input inputmode="decimal" bind:value={f.tax} /></label>
			<label>Tax is<select bind:value={f.taxMode}><option value="none">not collected</option><option value="added">added to the price</option><option value="included">inside the price</option></select></label>
			<label>Card fee, %<input inputmode="decimal" bind:value={f.fee} /></label>
			<label>Card fee, fixed<input inputmode="decimal" bind:value={f.feeFixed} /></label>
			<label>Currency exchange, %<input inputmode="decimal" bind:value={f.exchange} /></label>
		</div>
		<label class="check"><input type="checkbox" bind:checked={f.taxOnShipping} /> Shipping is taxed too</label>
	</details>
</section>

<style>
	.answer {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 1rem;
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.6rem;
		align-items: end;
		margin-bottom: 0.6rem;
	}
	.sum {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.25rem 1rem;
		margin: 0;
		font-size: 0.84rem;
		font-variant-numeric: tabular-nums;
	}
	.sum dt {
		color: var(--ink-2);
	}
	.sum dd {
		margin: 0;
		text-align: right;
	}
	.sum .total {
		padding-top: 0.35rem;
		border-top: 1px solid var(--line);
		color: var(--ink);
		font-weight: 600;
	}
</style>
