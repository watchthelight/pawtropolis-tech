<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import '$lib/components/shop/shop.css';
	import ProductView from '$lib/components/shop/ProductView.svelte';
	let { data } = $props();
</script>

<p class="back"><a href="/dashboard/merch/products/{data.id}">Back to the product</a> <span class="muted">This is the shop's page. Buying is switched off here.</span></p>
<div class="shop frame">
	<ProductView product={data.product} color={data.color} media="/dashboard/merch/media">
		{#snippet buy()}<div><button type="button" class="button main" disabled>Add to cart</button></div>{/snippet}
	</ProductView>
</div>

<style>
	.back {
		margin-bottom: 1rem;
	}
	.frame {
		min-height: 0;
		padding: clamp(1rem, 4vw, 2.5rem);
		border-radius: 12px;
	}
</style>
