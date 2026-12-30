<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import ProductView from '$lib/components/shop/ProductView.svelte';
	import { amountText, formatMoney } from '$lib/shared/merch/money';
	import { showDate } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	let product = $derived(data.product);
	let image = $derived(product.images[0]);
	let prices = $derived(product.variants.flatMap((v) => (v.price === null ? [] : [v.price])));
	let anyLeft = $derived(product.variants.some((v) => v.available));
	/** Search engines read this. "<" is escaped, so a text cannot end the script. */
	let facts = $derived(
		JSON.stringify({
			'@context': 'https://schema.org', '@type': 'Product', name: product.title, description: product.description,
			image: product.images.map((entry) => `${data.origin}/media/${entry.file}`),
			offers: { '@type': 'AggregateOffer', priceCurrency: 'USD', lowPrice: amountText(Math.min(...prices)), highPrice: amountText(Math.max(...prices)), offerCount: prices.length, availability: `https://schema.org/${anyLeft ? 'InStock' : 'OutOfStock'}` }
		}).replaceAll('<', '\\u003c')
	);
</script>

<svelte:head>
	<meta name="description" content={product.description.slice(0, 155)} />
	<link rel="canonical" href="{data.origin}/products/{product.slug}" />
	<meta property="og:title" content={product.title} />
	{#if image}<meta property="og:image" content="{data.origin}/media/{image.file}" />{/if}
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html `<script type="application/ld+json">${facts}</` + 'script>'}
</svelte:head>

<ProductView {product} color={data.color} media="/media">
	{#snippet buy({ variant })}
		{#if form?.message}<p class="note bad" role="alert">{form.message}</p>{/if}
		<div class="row">
			<label class="count">Quantity<select name="quantity">{#each Array.from({ length: data.maxQuantity }, (_, i) => i + 1) as n (n)}<option>{n}</option>{/each}</select></label>
			<button class="button main" disabled={!anyLeft}>{anyLeft ? (variant?.price ? `Add to cart, ${formatMoney(variant.price)}` : 'Add to cart') : 'Not available'}</button>
		</div>
	{/snippet}
	{#snippet extra()}
		<form method="GET" class="estimate" data-sveltekit-noscroll data-sveltekit-keepfocus>
			{#if data.color}<input type="hidden" name="color" value={data.color} />{/if}
			<label>Shipping to<select name="country" onchange={(event) => event.currentTarget.form?.requestSubmit()}><option value="">Choose a country</option>{#each data.countries as country (country.code)}<option value={country.code} selected={country.code === data.country}>{country.name}</option>{/each}</select></label>
			<button class="button small">Show</button>
			{#if data.estimate}
				<p class="full" role="status">{#if data.estimate.problem}{data.estimate.problem}.{:else}{@const way = data.estimate.options[0]!}About {formatMoney(way.charge)}, there between {showDate(way.from)} and {showDate(way.to)}.{#if way.duties === 'recipient'}{' '}Your country may ask for import charges on delivery.{/if}{/if}</p>
			{/if}
		</form>
	{/snippet}
</ProductView>

<style>
	.count {
		width: 6rem;
	}
	.row {
		align-items: end;
	}
	.estimate {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.75rem;
		align-items: end;
	}
	.full {
		grid-column: 1 / -1;
	}
</style>
