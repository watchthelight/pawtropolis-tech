<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { formatMoney } from '$lib/shared/merch/money';

	let { data, form } = $props();
	type Field = 'name' | 'line1' | 'line2' | 'city' | 'region' | 'postcode' | 'country' | 'phone' | 'email';
	const value = (field: Field) => form?.values[field] ?? data.known?.[field] ?? '';
	const error = (field: Field) => (form?.errors as Partial<Record<Field, string>> | undefined)?.[field];
	let chosen = $state<string | null>(null);
	let country = $derived(chosen ?? form?.values.country ?? data.country);
	let rule = $derived(data.rules[country]);
</script>

{#snippet field(name: Field, label: string, autocomplete: import('svelte/elements').HTMLInputAttributes['autocomplete'], required = true, type = 'text')}
	<label>{label}<input {name} {type} {autocomplete} {required} value={value(name)} aria-invalid={error(name) ? 'true' : undefined} aria-describedby={error(name) ? `${name}-error` : undefined} />{#if error(name)}<span class="error" id="{name}-error">{error(name)}</span>{/if}</label>
{/snippet}

<div class="stack">
	<h1>Where should it go?</h1>
	{#if form?.message}<p class="note bad" role="alert">{form.message}</p>{/if}
	<div class="two">
		<form class="panel stack" method="POST">
			{@render field('email', 'E-mail, for the order link and shipping news', 'email', true, 'email')}
			<label>Country<select name="country" autocomplete="country" required onchange={(event) => (chosen = event.currentTarget.value)} aria-invalid={error('country') ? 'true' : undefined}>
				<option value="">Choose a country</option>{#each data.countries as entry (entry.code)}<option value={entry.code} selected={entry.code === country}>{entry.name}</option>{/each}
			</select>{#if error('country')}<span class="error">{error('country')}</span>{/if}</label>
			{@render field('name', 'Full name', 'name')}
			{@render field('line1', 'Street and number', 'address-line1')}
			{@render field('line2', 'Apartment or company, if needed', 'address-line2', false)}
			<div class="pair">
				{@render field('city', 'City', 'address-level2')}
				{#if !rule || rule.postcode !== 'none'}{@render field('postcode', rule?.postcodeLabel || 'Postal code', 'postal-code', rule?.postcode === 'required')}{/if}
			</div>
			{#if rule?.regions}
				<label>{rule.regionLabel}<select name="region" autocomplete="address-level1" required={rule.region === 'required'} aria-invalid={error('region') ? 'true' : undefined}><option value="">Choose one</option>{#each Object.entries(rule.regions) as [code, label] (code)}<option value={code} selected={code === value('region')}>{label}</option>{/each}</select>{#if error('region')}<span class="error">{error('region')}</span>{/if}</label>
			{:else if !rule || rule.region !== 'none'}
				{@render field('region', rule?.regionLabel || 'State or region', 'address-level1', rule?.region === 'required')}
			{/if}
			{@render field('phone', 'Phone, for the carrier only', 'tel', false, 'tel')}
			<div class="row"><button class="button main">See shipping and total</button><a href="/cart">Back to the cart</a></div>
			<p class="muted">Only the makers and carriers of your order get this address. <a href="/privacy">Privacy</a></p>
		</form>
		<aside class="panel stack">
			<h2>Your items</h2>
			{#each data.lines as line (line.variantId)}<div class="item">{#if line.image}<img class="shot" src="/media/{line.image}" alt="" />{/if}<p>{line.title}<br /><span class="muted">{line.color}, {line.size}, {line.quantity} x {formatMoney(line.price)}</span></p></div>{/each}
			<dl class="sum"><dt class="total">Items</dt><dd class="total">{formatMoney(data.subtotal)}</dd></dl>
		</aside>
	</div>
</div>

<style>
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
		gap: 1.1rem;
		align-items: start;
	}
	.item {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0.8rem;
		align-items: center;
	}
</style>
