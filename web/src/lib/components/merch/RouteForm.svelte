<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import { amountText } from '$lib/shared/merch/money';
	import type { RouteRow } from '$lib/server/merch/shipping';

	let { profile, route }: { profile: number; route?: RouteRow } = $props();
	const cents = (value: number | undefined, currency = 'USD') => (value === undefined ? '' : amountText(value, currency));
	const list = (json: string | undefined) => (JSON.parse(json ?? '[]') as string[]).join(', ');
</script>

<form class="stack tight" method="POST" action="?/route" use:enhance={() => ({ update }) => update({ reset: false })}>
	<input type="hidden" name="profile" value={profile} />
	<div class="cols">
		{#if route}<input type="hidden" name="country" value={route.country} /><input type="hidden" name="method" value={route.method} />
		{:else}<label>Country code<input name="country" maxlength="2" placeholder="FR" required /></label><label>Short key<input name="method" value="standard" required /></label>{/if}
		<label>Name in the shop<input name="label" value={route?.label ?? 'Standard'} required /></label>
		<label>Supplier's currency<input name="currency" maxlength="3" value={route?.currency ?? 'USD'} required /></label>
	</div>
	<div class="cols">
		<label>Costs us, first item<input name="cost_first" inputmode="decimal" value={cents(route?.cost_first, route?.currency)} required /></label>
		<label>Costs us, each more<input name="cost_extra" inputmode="decimal" value={cents(route?.cost_extra, route?.currency)} required /></label>
		<label>Customer pays, first, USD<input name="charge_first" inputmode="decimal" value={cents(route?.charge_first)} required /></label>
		<label>Customer pays, each more, USD<input name="charge_extra" inputmode="decimal" value={cents(route?.charge_extra)} required /></label>
	</div>
	<div class="cols">
		<div class="label">Production, working days<span class="two"><input name="make_min_days" inputmode="numeric" value={route?.make_min_days ?? ''} aria-label="Shortest production" required /> to <input name="make_max_days" inputmode="numeric" value={route?.make_max_days ?? ''} aria-label="Longest production" required /></span></div>
		<div class="label">Transit, working days<span class="two"><input name="transit_min_days" inputmode="numeric" value={route?.transit_min_days ?? ''} aria-label="Shortest transit" required /> to <input name="transit_max_days" inputmode="numeric" value={route?.transit_max_days ?? ''} aria-label="Longest transit" required /></span></div>
		<label>Weight limit, grams<input name="max_weight_g" inputmode="numeric" value={route?.max_weight_g ?? ''} placeholder="none" /></label>
		<label>Import charges<select name="duties"><option value="none">none</option><option value="prepaid" selected={route?.duties === 'prepaid'}>we pay them</option><option value="recipient" selected={route?.duties === 'recipient'}>the customer pays them</option></select></label>
		<label>Prepaid charges per item<input name="duties_cost" inputmode="decimal" value={cents(route?.duties_cost, route?.currency)} /></label>
	</div>
	<div class="cols">
		<label>Not to these regions<input name="excluded_regions" value={list(route?.excluded_regions)} placeholder="AK, HI" /></label>
		<label>Not to postal codes that start with<input name="excluded_postcodes" value={list(route?.excluded_postcodes)} /></label>
		<label>Where the rate comes from<input name="source" value={route?.source ?? ''} placeholder="Rate table of May" required /></label>
	</div>
	<div class="row"><label class="check"><input type="checkbox" name="tracked" checked={route ? route.tracked === 1 : true} /> With tracking</label><label class="check"><input type="checkbox" name="active" checked={route ? route.active === 1 : true} /> In use</label><button class="btn small primary">Save as checked today</button></div>
</form>

<style>
	.two {
		display: flex;
		align-items: center;
		gap: 0.4rem;
	}
</style>
