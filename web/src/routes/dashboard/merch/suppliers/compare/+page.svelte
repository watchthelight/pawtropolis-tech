<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import { countryName } from '$lib/shared/merch/countries';
	import { amountText, formatMoney, percentText } from '$lib/shared/merch/money';
	import { showDate } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	let groups = $derived.by(() => {
		const map = new Map<string, typeof data.rows>();
		for (const row of data.rows) {
			const key = `${row.item}|${row.spec}|${row.country}`;
			map.set(key, [...(map.get(key) ?? []), row]);
		}
		return [...map.values()];
	});
	const COSTS = [['production', 'Production'], ['placements', 'Printing'], ['shipping', 'Shipping'], ['supplier_tax', 'Supplier tax']] as const;
	const best = (rows: typeof data.rows) => Math.max(...rows.filter((row) => row.missing.length === 0).map((row) => row.contribution));
</script>

<div class="stack">
	<p><a href="/dashboard/merch/suppliers">Suppliers</a></p>
	<h1>Compare suppliers</h1>
	<Notice {form} />
	<form class="card row end" method="GET">
		<label>Shop price<input class="short" name="price" inputmode="decimal" value={amountText(data.price)} /></label>
		<label>Shipping the customer pays<input class="short" name="shipping" inputmode="decimal" value={amountText(data.shipping)} /></label>
		<button class="btn primary">Compare</button>
		<p class="muted">The payment fee and your packaging cost are included.</p>
	</form>

	{#each groups as rows (rows[0]!.id)}
		<section class="card stack">
			<div><h2>{rows[0]!.item}, to {countryName(rows[0]!.country)}</h2><p class="muted">{rows[0]!.spec}</p></div>
			<div class="scroll">
				<table>
					<thead><tr><th>Supplier</th>{#each COSTS as [, label] (label)}<th class="r">{label}</th>{/each}<th class="r">Fee</th><th class="r">Total cost</th><th class="r">You keep</th><th class="r">Margin</th><th>Delivery</th><th></th></tr></thead>
					<tbody>
						{#each rows as row (row.id)}
							{@const complete = row.missing.length === 0}
							<tr class:picked={complete && rows.length > 1 && row.contribution === best(rows)}>
								<td>{row.supplier}{#if row.is_sample}<br /><span class="faint">sample numbers</span>{:else if row.source}<br /><span class="faint">{row.source}, {showDate(row.updated_at)}</span>{/if}</td>
								{#each COSTS as [key] (key)}
									<td class="r num">
										{#if row[key] === null}<span class="bad">missing</span>{:else}{formatMoney(row[key])}{#if row[`${key}_known`] === 'estimated'}<br /><span class="faint">estimate</span>{/if}{/if}
									</td>
								{/each}
								<td class="r num">{formatMoney(row.fee)}</td>
								<td class="r num">{complete ? '' : 'over '}{formatMoney(row.totalCost)}</td>
								<td class="r num" class:good={complete && row.contribution > 0} class:bad={row.contribution < 0}>{complete ? '' : 'under '}{formatMoney(row.contribution)}</td>
								<td class="r num">{row.margin === null ? '' : `${complete ? '' : 'under '}${percentText(row.margin, 1)}%`}</td>
								<td>{row.delivery_days}</td>
								<td><form method="POST" action="?/remove" use:enhance><input type="hidden" name="id" value={row.id} /><button class="btn small" aria-label="Remove {row.supplier}">Remove</button></form></td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
		</section>
	{:else}
		<p class="card muted">No numbers yet. Ask each supplier for the same item, print and destination, then enter the answers here.</p>
	{/each}

	<details class="card">
		<summary>Add a quote from a supplier</summary>
		<form class="stack" method="POST" action="?/save" use:enhance>
			<div class="cols">
				<label>Item<input name="item" placeholder="Hoodie" required /></label>
				<label>Exact spec<input name="spec" placeholder="Same blank, size L, front print" /></label>
				<label>Supplier<input name="supplier" required /></label>
				<label>Ships to (code)<input name="country" maxlength="2" placeholder="US" required /></label>
			</div>
			<div class="cols">
				{#each COSTS as [key, label] (key)}
					<div class="label">{label}, USD
						<input name={key} inputmode="decimal" aria-label={label} placeholder="Leave empty if unknown" />
						<select name="{key}_known" aria-label="{label}: how sure"><option value="known">Confirmed</option><option value="estimated">Estimate</option></select>
					</div>
				{/each}
			</div>
			<div class="cols"><label>Delivery time<input name="delivery_days" placeholder="5 to 8 working days" /></label><label>Where the numbers come from<input name="source" placeholder="Price list of June" /></label></div>
			<p class="muted">An empty cost shows as missing. It is never counted as zero.</p>
			<div><button class="btn primary">Save the quote</button></div>
		</form>
	</details>
</div>
