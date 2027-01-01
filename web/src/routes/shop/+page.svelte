<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { formatMoney } from '$lib/shared/merch/money';
	let { data } = $props();
	let collections = $derived([...new Set(data.products.map((product) => product.collection))]);
	let cover = $derived(data.products.find((product) => product.image)?.image);
	const price = (from: number, to: number) => (from === to ? formatMoney(from) : `From ${formatMoney(from)}`);
</script>

<svelte:head>
	<meta name="description" content="Hoodies, shirts and more with Pawtropolis art, made after you order." />
	<link rel="canonical" href="{data.origin}/" />
	<meta property="og:title" content="Pawtropolis Merch" />
	{#if cover}<meta property="og:image" content="{data.origin}/media/{cover.file}" />{/if}
</svelte:head>

<div class="stack page">
	<div class="stack tight">
		<h1>Made for the city</h1>
		<p class="lead">Pawtropolis art on things you can wear. Each piece is made after you order it{data.countries > 1 ? ` and ships to ${data.countries} countries` : ''}.</p>
	</div>
	{#each collections as collection (collection)}
		<section class="stack" aria-label={collection || 'Products'}>
			{#if collection}<h2>{collection}</h2>{/if}
			<ul>
				{#each data.products.filter((product) => product.collection === collection) as product (product.slug)}
					<li>
						<a class="card" href="/products/{product.slug}">
							{#if product.image}<img src="/media/{product.image.file}" alt={product.image.alt} width={product.image.width} height={product.image.height} loading="lazy" />{:else}<span class="blank"></span>{/if}
							<span class="text"><b>{product.title}</b><span class="num">{price(product.priceFrom, product.priceTo)}</span><span class="muted">{product.soldOut ? 'Not available right now' : product.colors.join(', ')}</span></span>
						</a>
					</li>
				{/each}
			</ul>
		</section>
	{:else}
		<p class="panel">Nothing is on sale yet. Come back soon.</p>
	{/each}
</div>

<style>
	.page {
		gap: 2.5rem;
	}
	.lead {
		font-size: 1.15rem;
		max-width: 38rem;
	}
	ul {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 17rem), 1fr));
		gap: 1.75rem;
	}
	a {
		display: block;
		height: 100%;
		background: var(--paper);
		border: 2px solid var(--ink);
		border-radius: 18px;
		overflow: hidden;
		text-decoration: none;
		box-shadow: var(--lift);
		transition: transform 140ms ease-out, box-shadow 140ms ease-out;
	}
	a:hover {
		transform: translate(-3px, -3px);
		box-shadow: 9px 9px 0 var(--ink);
	}
	img,
	.blank {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 1;
		object-fit: cover;
		background: var(--ground);
		border-bottom: 2px solid var(--ink);
	}
	.text {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.15rem 1rem;
		padding: 0.9rem 1.1rem 1.1rem;
	}
	b {
		font: 600 1.15rem/1.25 'Fredoka Variable', sans-serif;
	}
</style>
