<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Calculator from '$lib/components/merch/Calculator.svelte';
	import Notice from '$lib/components/merch/Notice.svelte';
	import State from '$lib/components/merch/State.svelte';
	import { sellAt } from '$lib/shared/merch/calculator';
	import { amountText, formatMoney, parseAmount, percentText } from '$lib/shared/merch/money';
	import { SvelteMap } from 'svelte/reactivity';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	let chosen = $state<number[]>([]);
	let open = $state<number | null>(null);
	/** Prices typed or taken over, not saved yet. */
	let drafts = new SvelteMap<number, string>();
	let review = $state(false);
	let way = $state('margin');
	/** Changes when new prices were worked out, so the calculator starts over with them. */
	let round = $state(0);

	$effect(() => {
		if (form && 'proposal' in form && form.proposal) {
			for (const change of form.proposal.changes) drafts.set(change.variantId, amountText(change.price));
			review = true;
			round = Date.now();
		}
	});

	let openRow = $derived(data.rows.find((row) => row.variantId === (open ?? data.rows[0]?.variantId)) ?? null);
	const earn = (cost: number | null, price: number | null) =>
		cost === null || price === null || price <= 0
			? null
			: sellAt(price, {
					quantity: 1, discount: 0, shippingCharged: 0, shippingPaid: 0, production: cost, printing: 0, duties: 0, packaging: data.rules.packagingCost,
					supplierTax: 0, taxPpm: 0, taxMode: 'none', taxOnShipping: false, feePpm: data.rules.feePpm, feeFixed: data.rules.feeFixed
				});
	let rows = $derived(
		data.rows.map((row) => {
			const typed = drafts.get(row.variantId);
			const next = typed === undefined ? null : parseAmount(typed, 'USD');
			const price = next ?? row.price;
			return { ...row, typed, next, changed: next !== null && next !== row.price, result: earn(row.cost, price), before: earn(row.cost, row.price) };
		})
	);
	let changes = $derived(rows.filter((row) => row.changed && row.next! > 0));
	let low = $derived(changes.filter((row) => row.result && (row.result.margin ?? -1) < data.rules.marginFloorPpm));
	const tone = (margin: number | null) => (margin === null || margin < 0 ? 'bad' : margin < data.rules.marginFloorPpm ? 'warn' : 'good');
	const all = $derived(chosen.length === data.rows.length && data.rows.length > 0);
</script>

<div class="stack">
	<div class="row between">
		<h1>Pricing</h1>
		{#if data.product}<p class="muted">Only {data.product}. <a href="{BASE}/pricing">Show all</a></p>{/if}
	</div>
	<Notice {form} />

	{#if data.rows.length === 0}
		<div class="card stack"><h2>Nothing to price yet</h2><p><a href="{BASE}/products/add">Add a product from a supplier</a> first.</p></div>
	{:else}
		<div class="split">
			<div class="stack">
				<form class="card row end" method="POST" action="?/propose" use:enhance={() => ({ update }) => update({ reset: false })}>
					{#each chosen as id (id)}<input type="hidden" name="variant" value={id} />{/each}
					<label>For {chosen.length} chosen
						<select name="way" bind:value={way}><option value="margin">reach a margin of</option><option value="fixed">set the price to</option><option value="more">raise the price by</option><option value="less">lower the price by</option></select>
					</label>
					<label>{way === 'margin' ? 'Percent' : 'USD'}<input class="short" name="value" inputmode="decimal" value={way === 'margin' ? percentText(data.rules.marginTargetPpm, 1) : ''} required /></label>
					<label>Round up to<select name="ending"><option value="">the cent</option><option value="0">full dollars</option><option value="99">.99</option><option value="50">.50</option></select></label>
					<button class="btn" disabled={chosen.length === 0}>Work out prices</button>
				</form>
				{#if form && 'proposal' in form && form.proposal?.skipped}<p class="notice warn">{form.proposal.skipped} variants were left out: a cost or a price is missing.</p>{/if}

				<div class="card scroll">
					<table>
						<thead>
							<tr><th><input type="checkbox" checked={all} onchange={() => (chosen = all ? [] : data.rows.map((row) => row.variantId))} aria-label="Choose all" /></th><th></th><th>Variant</th><th>Supplier</th><th class="r">Cost</th><th class="r">Price now</th><th>New price</th><th class="r">Fee</th><th class="r">You keep</th><th class="r">Margin</th><th>Status</th></tr>
						</thead>
						<tbody>
							{#each rows as row (row.variantId)}
								<tr class:picked={openRow?.variantId === row.variantId}>
									<td><input type="checkbox" value={row.variantId} bind:group={chosen} aria-label="Choose {row.sku}" /></td>
									<td>{#if row.image}<img class="thumb" src="{BASE}/media/{row.image}" alt="" loading="lazy" />{:else}<span class="thumb"></span>{/if}</td>
									<td><button type="button" class="open" onclick={() => (open = row.variantId)}>{row.title}</button><br /><span class="faint">{row.color} {row.size}, {row.sku}</span></td>
									<td>{row.supplier}</td>
									<td class="r num">{row.costText.amount === null ? 'unknown' : formatMoney(row.costText.amount, row.costText.currency)}{#if row.costText.amount !== null && row.approvedCost !== null && row.costText.amount !== row.approvedCost}<br /><span class="warn">was {formatMoney(row.approvedCost, row.costText.currency)}</span>{/if}</td>
									<td class="r num">{row.price === null ? 'none' : formatMoney(row.price)}</td>
									<td><input class="short" inputmode="decimal" value={row.typed ?? (row.price === null ? '' : amountText(row.price))} oninput={(event) => drafts.set(row.variantId, event.currentTarget.value)} class:changed={row.changed} aria-label="New price of {row.sku}" /></td>
									<td class="r num">{row.result ? formatMoney(row.result.fee) : ''}</td>
									<td class="r num">{row.result ? formatMoney(row.result.contribution) : ''}</td>
									<td class="r num {row.result ? tone(row.result.margin) : ''}">{row.result?.margin == null ? 'N/A' : `${percentText(row.result.margin, 1)}%`}</td>
									<td><State state={row.state} />{#if row.issues.length > 0}<br /><span class="faint" title={row.issues.join('. ')}>{row.issues[0]}{row.issues.length > 1 ? ` and ${row.issues.length - 1} more` : ''}</span>{/if}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				</div>
				<p class="faint">Margins here count item cost, packaging and the home card fee, with shipping passed on at cost. The calculator has the numbers for a country.</p>

				{#if changes.length > 0}
					<section class="card stack bar">
						<div class="row between">
							<h2>{changes.length} {changes.length === 1 ? 'price is' : 'prices are'} not saved</h2>
							<div class="row"><button type="button" class="btn small" onclick={() => { drafts.clear(); review = false; }}>Forget them</button>{#if !review}<button type="button" class="btn primary" onclick={() => (review = true)}>Look and save</button>{/if}</div>
						</div>
						{#if review}
							<form class="stack" method="POST" action="?/save" use:enhance={() => async ({ result, update }) => { await update({ reset: false }); if (result.type === 'success') { drafts.clear(); review = false; chosen = []; } }}>
								<div class="scroll"><table>
									<thead><tr><th>Variant</th><th class="r">Before</th><th class="r">After</th><th class="r">You keep before</th><th class="r">After</th></tr></thead>
									<tbody>{#each changes as row (row.variantId)}<tr>
										<td>{row.title}, {row.color} {row.size}<input type="hidden" name="price.{row.variantId}" value={amountText(row.next!)} /><input type="hidden" name="before.{row.variantId}" value={row.price ?? ''} /></td>
										<td class="r num">{row.price === null ? 'none' : formatMoney(row.price)}</td><td class="r num"><b>{formatMoney(row.next!)}</b></td>
										<td class="r num">{row.before ? formatMoney(row.before.contribution) : ''}</td><td class="r num">{row.result ? formatMoney(row.result.contribution) : 'unknown'}</td>
									</tr>{/each}</tbody>
								</table></div>
								{#if low.length > 0}<p class="notice warn">Under the margin floor of {percentText(data.rules.marginFloorPpm, 1)}%: {low.map((row) => row.sku).join(', ')}. They will not sell until you allow it on the product page.</p>{/if}
								{#if changes.some((row) => row.state === 'published')}<p class="muted">Published products change in the shop at once. Orders that exist keep their price.</p>{/if}
								<div class="row end"><label>Reason, for the history<input name="reason" maxlength="200" /></label><button class="btn primary">Save {changes.length} {changes.length === 1 ? 'price' : 'prices'}</button></div>
							</form>
						{/if}
					</section>
				{/if}
			</div>
			{#if openRow}
				{#key `${openRow.variantId}-${round}`}
					<Calculator row={openRow} start={parseAmount(drafts.get(openRow.variantId) ?? '', 'USD') ?? openRow.price} lanes={openRow.profileId === null ? [] : (data.lanes[openRow.profileId] ?? [])} rules={data.rules} onuse={(price) => drafts.set(openRow.variantId, amountText(price))} />
				{/key}
			{/if}
		</div>
	{/if}
</div>

<style>
	.open {
		padding: 0;
		border: 0;
		background: none;
		color: var(--sage-bright);
		font: inherit;
		text-align: left;
		text-decoration: underline;
		text-decoration-color: var(--line-strong);
		text-underline-offset: 3px;
		cursor: pointer;
	}
	input.changed {
		border-color: var(--brand-magenta) !important;
	}
	.bar {
		position: sticky;
		bottom: 0.75rem;
		border-color: var(--line-strong) !important;
		box-shadow: var(--shadow-lg);
		max-height: 70vh;
		overflow-y: auto;
	}
</style>
