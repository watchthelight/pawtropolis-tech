<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import RouteForm from '$lib/components/merch/RouteForm.svelte';
	import { countryName } from '$lib/shared/merch/countries';
	import { formatMoney, percentText } from '$lib/shared/merch/money';
	import { showDate } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	let quote = $derived(form && 'quote' in form ? form.quote : null);
	const DUTIES: Record<string, string> = { none: 'none', prepaid: 'we pay', recipient: 'customer pays' };
	const TAX: Record<string, string> = { none: 'not collected', added: 'on top', included: 'in the price' };
	const span = (from: number, to: number) => (from === to ? `${from}` : `${from} to ${to}`);
	let hasRoute = $derived(new Set(data.profiles.flatMap((p) => p.routes.filter((r) => r.active && r.checked_at).map((r) => r.country))));
</script>

{#snippet marketForm(market?: (typeof data.markets)[number])}
	<form class="stack tight" method="POST" action="?/market" use:enhance={() => ({ update }) => update({ reset: false })}>
		<div class="cols">
			{#if market}<input type="hidden" name="country" value={market.country} />{:else}<label>Country code<input name="country" maxlength="2" placeholder="FR" required /></label>{/if}
			<label>Sales tax<select name="tax_mode"><option value="none">not collected</option><option value="added" selected={market?.tax_mode === 'added'}>added to the price</option><option value="included" selected={market?.tax_mode === 'included'}>inside the price</option></select></label>
			<label>Rate, %<input name="tax" inputmode="decimal" value={percentText(market?.tax_ppm ?? 0, 3)} required /></label>
			<label>Rates per region<textarea name="region_tax" rows="2" placeholder="ON 13">{Object.entries(market?.regions ?? {}).map(([region, ppm]) => `${region} ${percentText(ppm, 3)}`).join('\n')}</textarea></label>
		</div>
		<label>What was checked, and where<textarea name="note" rows="2">{market?.note ?? ''}</textarea></label>
		<div class="row"><label class="check"><input type="checkbox" name="tax_on_shipping" checked={market?.tax_on_shipping === 1} /> Shipping is taxed</label><label class="check"><input type="checkbox" name="reviewed" checked={market?.reviewed_at != null} /> I checked tax, import and consumer rules</label><label class="check"><input type="checkbox" name="open" checked={market?.open === 1} /> Open for orders</label><button class="btn small primary">Save</button></div>
	</form>
{/snippet}

<div class="stack">
	<h1>Shipping</h1>
	<p class="muted">A customer can choose a country when it is open here and a checked rate exists for the item. Everything else is refused at the checkout. There is no fallback rate.</p>
	<Notice {form} />

	<div class="split">
		<div class="stack">
			<section class="card stack">
				<h2>Countries</h2>
				<div class="scroll"><table>
					<thead><tr><th>Country</th><th>State</th><th>Tax</th><th>Checked</th><th></th></tr></thead>
					<tbody>{#each data.markets as market (market.country)}
						<tr><td>{countryName(market.country)}</td>
							<td>{#if market.open && market.reviewed_at && hasRoute.has(market.country)}<span class="pill good">Open</span>{:else if market.open}<span class="pill warn">No rate</span>{:else}<span class="pill">Closed</span>{/if}</td>
							<td>{market.tax_mode === 'none' ? TAX.none : `${Number(percentText(market.tax_ppm, 3))}% ${TAX[market.tax_mode]}`}{#if Object.keys(market.regions).length}<br /><span class="faint">{Object.entries(market.regions).map(([r, ppm]) => `${r} ${percentText(ppm, 3)}%`).join(', ')}</span>{/if}</td>
							<td>{showDate(market.reviewed_at)}<br /><span class="faint">{market.note}</span></td>
							<td></td></tr>
						<tr class="edit"><td colspan="5"><details><summary>Change {countryName(market.country)}</summary>{@render marketForm(market)}</details></td></tr>
					{:else}<tr><td colspan="5" class="muted">No country yet.</td></tr>{/each}</tbody>
				</table></div>
				<details><summary>Add a country</summary>{@render marketForm()}</details>
			</section>

			{#each data.profiles as profile (profile.id)}
				<section class="card stack">
					<div><h2>{profile.supplier_name}: {profile.name}</h2><p class="muted">Profile {profile.key}{profile.ships_from ? `, ships from ${countryName(profile.ships_from)}` : ''}</p></div>
					<div class="scroll"><table>
						<thead><tr><th>To</th><th>Method</th><th class="r">Costs us</th><th class="r">Customer pays</th><th>Working days</th><th>Import charges</th><th>Checked</th></tr></thead>
						<tbody>{#each profile.routes as route (route.id)}
							<tr class:off={!route.active}><td>{countryName(route.country)}</td><td>{route.label}{route.tracked ? '' : ', no tracking'}{#if !route.active}<br /><span class="warn">switched off</span>{/if}</td>
								<td class="r num">{formatMoney(route.cost_first, route.currency)}<br /><span class="faint">+{formatMoney(route.cost_extra, route.currency)} each</span></td>
								<td class="r num">{formatMoney(route.charge_first)}<br /><span class="faint">+{formatMoney(route.charge_extra)} each</span></td>
								<td>{span(route.make_min_days, route.make_max_days)} to make<br />{span(route.transit_min_days, route.transit_max_days)} on the way</td>
								<td>{DUTIES[route.duties]}</td><td>{showDate(route.checked_at)}<br /><span class="faint">{route.source}</span></td></tr>
							<tr class="edit"><td colspan="7"><details><summary>Change</summary><RouteForm profile={profile.id} {route} /></details></td></tr>
						{:else}<tr><td colspan="7" class="muted">No rate. Items with this profile cannot be sold.</td></tr>{/each}</tbody>
					</table></div>
					<details><summary>Add a rate</summary><RouteForm profile={profile.id} /></details>
				</section>
			{:else}<p class="card muted">Shipping profiles come with the supplier's file. Import one first.</p>{/each}
		</div>

		<section class="card stack side">
			<h2>Try an address</h2>
			<form class="stack tight" method="POST" action="?/quote" use:enhance={() => ({ update }) => update({ reset: false })}>
				<label>Country<select name="country">{#each data.markets as market (market.country)}<option value={market.country}>{countryName(market.country)}</option>{/each}</select></label>
				<div class="pair"><label>Region<input name="region" placeholder="CA" /></label><label>Postal code<input name="postcode" /></label></div>
				{#each [1, 2, 3] as n (n)}
					<div class="item"><select name="variant{n}" aria-label="Item {n}"><option value="">{n === 1 ? 'Choose an item' : 'Another item'}</option>{#each data.variants as variant (variant.id)}<option value={variant.id}>{variant.label}</option>{/each}</select><input name="quantity{n}" inputmode="numeric" value="1" aria-label="Count of item {n}" /></div>
				{/each}
				<div><button class="btn small primary">Show packages</button></div>
			</form>
			{#if quote}
				{#each quote.packages as pack, index (index)}
					<div class="pack">
						<h3>Package {index + 1}, {pack.supplierName}</h3><p class="faint">{pack.items.join(', ')}</p>
						{#if pack.problem}<p class="notice bad">{pack.problem}</p>{/if}
						{#each pack.options as option (option.method)}<p>{option.label}: {formatMoney(option.charge)}, costs us {formatMoney(option.cost + option.dutiesCost)}<br /><span class="faint">{span(option.makeDays[0] + option.transitDays[0], option.makeDays[1] + option.transitDays[1])} working days in all</span></p>{/each}
					</div>
				{/each}
				<p class="muted">Tax: {quote.tax.mode === 'none' ? 'none' : `${formatMoney(quote.tax.total)} ${TAX[quote.tax.mode]}, with the cheapest methods`}</p>
			{/if}
		</section>
	</div>
</div>

<style>
	.edit td {
		padding-top: 0;
	}
	tr:has(+ .edit) td {
		border-bottom: 0;
	}
	.off td {
		color: var(--ink-3);
	}
	.pair {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: 0.6rem;
	}
	.item {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 3.5rem;
		gap: 0.5rem;
	}
	.pack {
		border-top: 1px solid var(--line);
		padding-top: 0.75rem;
		font-size: 0.86rem;
	}
</style>
