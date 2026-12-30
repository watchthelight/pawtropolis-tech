<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import '$lib/components/shop/shop.css';
	import { page } from '$app/stores';
	import { ShoppingBag } from 'lucide-svelte';

	let { data, children } = $props();
	const PAGES = [['/shipping', 'Shipping'], ['/returns', 'Returns'], ['/privacy', 'Privacy'], ['/terms', 'Terms'], ['/contact', 'Contact']];
</script>

<svelte:head>
	<title>{$page.data.title ? `${$page.data.title} | Pawtropolis Merch` : 'Pawtropolis Merch'}</title>
	{#if PAGES.some(([href]) => href === $page.url.pathname)}<link rel="canonical" href="{data.origin}{$page.url.pathname}" />{/if}
	<meta property="og:site_name" content="Pawtropolis Merch" />
</svelte:head>

<div class="shop">
	<a class="skip" href="#main">Skip to the content</a>
	{#if data.test}<p class="test">Test shop. Nothing here is real, and nothing will be charged or shipped.</p>{/if}
	<header>
		<div class="wrap bar">
			<a class="brand" href="/"><img src="/paw-logo.png" alt="" width="44" height="44" /><span>Pawtropolis Merch</span></a>
			<a class="cart" href="/cart"><ShoppingBag size={20} aria-hidden="true" /> Cart <b aria-label="{data.cartCount} items">{data.cartCount}</b></a>
		</div>
		<svg class="drips" viewBox="0 0 1200 46" preserveAspectRatio="xMidYMin slice" aria-hidden="true"><path d="M0 0H1200V8H1135q-6 0-6 6v10a9 9 0 0 1-18 0v-10q0-6-6-6H1107q-6 0-6 6v20a13 13 0 0 1-26 0v-20q0-6-6-6H914q-6 0-6 6v4a8 8 0 0 1-16 0v-4q0-6-6-6H886q-6 0-6 6v18a12 12 0 0 1-24 0v-18q0-6-6-6H851q-6 0-6 6v7a9 9 0 0 1-18 0v-7q0-6-6-6H628q-6 0-6 6v15a12 12 0 0 1-24 0v-15q0-6-6-6H594q-6 0-6 6v4a8 8 0 0 1-16 0v-4q0-6-6-6H341q-6 0-6 6v20a13 13 0 0 1-26 0v-20q0-6-6-6H303q-6 0-6 6v9a9 9 0 0 1-18 0v-9q0-6-6-6H137q-6 0-6 6v12a11 11 0 0 1-22 0v-12q0-6-6-6H105q-6 0-6 6v3a7 7 0 0 1-14 0v-3q0-6-6-6H0z" /></svg>
	</header>
	{#if !data.open}<p class="wrap closed note">The checkout is closed at the moment. You can look around, and your cart is kept.</p>{/if}
	<main id="main" class="wrap">{@render children()}</main>
	<footer>
		<svg viewBox="0 0 1200 70" preserveAspectRatio="xMidYMax slice" aria-hidden="true"><path d="M0 70V44h70V20h50v30h60V8h46v36h70V26h54v24h70V2h40v40h80V22h60v24h60V10h52v34h72V28h50v18h64V6h44v38h70V24h54v22h64V14h40v30h30v26z" /></svg>
		<div class="foot"><div class="wrap row between"><nav class="row" aria-label="Shop information">{#each PAGES as [href, label] (href)}<a {href}>{label}</a>{/each}</nav><p>The fan shop of the Pawtropolis community</p></div></div>
	</footer>
</div>

<style>
	.skip {
		position: absolute;
		left: 1rem;
		top: -4rem;
		z-index: 10;
		padding: 0.6rem 1rem;
		background: #fff;
		border: 2px solid var(--ink);
	}
	.skip:focus {
		top: 0.5rem;
	}
	.test {
		background: var(--peach);
		color: var(--ink);
		text-align: center;
		padding: 0.35rem 1rem;
		font-size: 0.88rem;
		font-weight: 600;
	}
	header {
		position: relative;
		z-index: 1;
	}
	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
		padding-block: 0.7rem;
		position: relative;
	}
	header::before {
		content: '';
		position: absolute;
		inset: 0;
		background: var(--ink);
	}
	.brand {
		display: flex;
		align-items: center;
		gap: 0.6rem;
		color: #fff !important;
		font: 600 1.3rem/1 'Fredoka Variable', sans-serif;
		text-decoration: none;
	}
	.cart {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		min-height: 2.75rem;
		padding: 0 0.5rem 0 1rem;
		border-radius: 999px;
		background: #fff;
		color: var(--ink) !important;
		font-weight: 600;
		text-decoration: none;
	}
	.cart b {
		display: grid;
		place-items: center;
		min-width: 1.75rem;
		height: 1.75rem;
		border-radius: 999px;
		background: var(--pink);
		color: #fff;
		font-size: 0.9rem;
	}
	.drips {
		position: absolute;
		top: 100%;
		left: 0;
		width: 100%;
		height: max(46px, 3.84vw);
		margin-top: -1px;
		fill: var(--ink);
		pointer-events: none;
	}
	.closed {
		margin-top: 3rem;
	}
	main {
		flex: 1;
		padding-block: 3.5rem 4rem;
	}
	footer svg {
		display: block;
		width: 100%;
		height: 70px;
		fill: var(--sky);
	}
	.foot {
		background: var(--ink);
		color: #fff;
		padding-block: 1.25rem;
	}
	.foot a {
		min-height: 2.75rem;
		display: inline-flex;
		align-items: center;
	}
	@media (max-width: 480px) {
		.brand {
			font-size: 1.05rem;
		}
	}
</style>
