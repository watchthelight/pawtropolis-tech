<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<!-- The product page. The operator's preview shows the same one with buying switched off. -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { formatMoney } from '$lib/shared/merch/money';
	import type { ShopProduct } from '$lib/server/merch/storefront';

	let { product, color, media, buy, extra }: {
		product: ShopProduct;
		color: string | null;
		/** Folder of the pictures: the shop and the dashboard serve them under different paths. */
		media: string;
		buy: Snippet<[{ variant: ShopProduct['variants'][number] | null }]>;
		extra?: Snippet;
	} = $props();

	let colors = $derived([...new Set(product.variants.map((variant) => variant.color))]);
	let shown = $derived(colors.find((entry) => entry === color) ?? product.variants.find((v) => v.available)?.color ?? colors[0] ?? '');
	let sizes = $derived(product.variants.filter((variant) => variant.color === shown));
	let picked = $state<number | null>(null);
	let variant = $derived(sizes.find((entry) => entry.id === picked) ?? (sizes.length === 1 ? sizes[0]! : null));
	let images = $derived(product.images.filter((image) => image.color === shown || image.color === ''));
	let at = $state(0);
	let main = $derived(images[at] ?? images[0]);
	let prices = $derived(sizes.flatMap((entry) => (entry.price === null ? [] : [entry.price])));
	let price = $derived(variant?.price ?? (prices.length ? Math.min(...prices) : null));
</script>

<div class="product">
	<div class="stack tight">
		{#if main}<img class="main" src="{media}/{main.file}" alt={main.alt} width={main.width} height={main.height} fetchpriority="high" />{:else}<div class="main"></div>{/if}
		{#if main?.sample}<p class="muted">A sample drawing, not a photo of the product.</p>{/if}
		{#if images.length > 1}
			<div class="row">{#each images as image, index (image.file)}<button type="button" class="pick" class:on={image === main} onclick={() => (at = index)} aria-label="Picture {index + 1}: {image.alt}"><img class="shot" src="{media}/{image.file}" alt="" loading="lazy" /></button>{/each}</div>
		{/if}
	</div>

	<div class="stack">
		<div class="stack tight">
			<h1>{product.title}</h1>
			<p class="price">{price === null ? 'No price yet' : `${variant || Math.min(...prices) === Math.max(...prices) ? '' : 'From '}${formatMoney(price)}`}</p>
		</div>
		{#if colors.length > 1 || shown}
			<div class="stack tight"><h2 class="ask">Color: {shown}</h2>
				<div class="row">{#each colors as entry (entry)}<a class="choice" class:on={entry === shown} aria-current={entry === shown ? 'true' : undefined} href="?color={encodeURIComponent(entry)}" data-sveltekit-noscroll data-sveltekit-replacestate onclick={() => (at = 0)}>{entry}</a>{/each}</div>
			</div>
		{/if}
		<form method="POST" action="?/add{shown ? `&color=${encodeURIComponent(shown)}` : ''}" class="stack" id="buy">
			<fieldset>
				<legend class="ask">Size</legend>
				<div class="row">
					{#each sizes as entry (entry.id)}
						<label class="choice size" class:gone={!entry.available}><input type="radio" name="variant" value={entry.id} bind:group={picked} disabled={!entry.available} required /><span>{entry.size || 'One size'}{#if !entry.available}<span class="sr">, not available</span>{/if}</span></label>
					{/each}
				</div>
			</fieldset>
			{@render buy({ variant })}
		</form>
		<p>{product.description}</p>
		{#if product.makeDays}<p class="muted">Made for you in about {product.makeDays[0]} to {product.makeDays[1]} working days. Shipping comes on top.</p>{/if}
		{@render extra?.()}

		{#if product.sizeText}
			<details><summary>Size guide</summary>
				{#if product.sizeGuide}
					{@const guide = product.sizeGuide}
					<div class="scroll"><table><thead><tr>{#each guide.header as cell (cell)}<th>{cell}</th>{/each}</tr></thead><tbody>{#each guide.cm as row, r (row[0])}<tr>{#each row as cell, c (c)}<td class="num">{#if c === 0}<b>{cell}</b>{:else}{cell} cm<br /><span class="muted">{guide.inches[r]![c]} in</span>{/if}</td>{/each}</tr>{/each}</tbody></table></div>
				{:else}<p class="lines">{product.sizeText}</p>{/if}
			</details>
		{/if}
		{#if product.materials}<details><summary>Material</summary><p class="lines">{product.materials}</p></details>{/if}
		{#if product.care}<details><summary>Care</summary><p class="lines">{product.care}</p></details>{/if}
		<details><summary>Returns</summary><p class="lines">{product.returnsNote || 'It is made for you, so it cannot go back because of the size or the color. If it arrives damaged, misprinted or wrong, we replace or refund it.'}</p><p><a href="/returns">All about returns</a></p></details>
	</div>
</div>

<style>
	.product {
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
		gap: clamp(1.5rem, 4vw, 3rem);
		align-items: start;
	}
	@media (max-width: 860px) {
		.product {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	.main {
		display: block;
		width: 100%;
		height: auto;
		aspect-ratio: 1;
		object-fit: cover;
		background: #fff;
		border: 2px solid var(--ink);
		border-radius: 22px;
		box-shadow: 7px 7px 0 var(--ink);
	}
	.pick {
		padding: 0;
		border: 0;
		background: none;
		border-radius: 12px;
		cursor: pointer;
	}
	.pick.on {
		outline: 3px solid var(--pink);
		outline-offset: 2px;
	}
	.price {
		font: 600 1.6rem/1.2 'Fredoka Variable', sans-serif;
	}
	.ask,
	legend {
		font: 600 1rem/1.3 'Figtree Variable', sans-serif !important;
		padding: 0;
		margin-bottom: 0.4rem;
	}
	fieldset {
		border: 0;
		margin: 0;
		padding: 0;
	}
	.choice {
		display: inline-grid;
		place-items: center;
		min-width: 3.25rem;
		min-height: 2.85rem;
		padding: 0 0.95rem;
		border: 2px solid var(--ink);
		border-radius: 12px;
		background: #fff;
		font-weight: 600;
		text-decoration: none;
		cursor: pointer;
	}
	.choice.on,
	.size:has(:checked) {
		background: var(--ink);
		color: #fff;
	}
	.size {
		position: relative;
	}
	.size input {
		position: absolute;
		inset: 0;
		opacity: 0;
		cursor: inherit;
	}
	.size:has(:focus-visible) {
		outline: 3px solid var(--pink);
		outline-offset: 3px;
	}
	.gone {
		border-color: #8b8aa3;
		border-style: dashed;
		background: transparent;
		color: #5b5a72;
		text-decoration: line-through;
		cursor: not-allowed;
	}
	details {
		border-top: 2px solid var(--ink);
		padding-top: 0.75rem;
	}
	summary {
		cursor: pointer;
		font: 600 1.08rem/1.4 'Fredoka Variable', sans-serif;
		min-height: 2rem;
	}
	.lines {
		white-space: pre-line;
	}
	.scroll {
		overflow-x: auto;
	}
	.sr {
		position: absolute;
		width: 1px;
		height: 1px;
		overflow: hidden;
		clip-path: inset(50%);
	}
</style>
