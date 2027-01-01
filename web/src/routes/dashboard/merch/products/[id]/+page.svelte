<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import State from '$lib/components/merch/State.svelte';
	import { amountText, formatMoney, percentText } from '$lib/shared/merch/money';
	import { showTime } from '$lib/shared/merch/labels';
	import { ArrowDown, ArrowUp, Check, Eye, X } from 'lucide-svelte';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	let product = $derived(data.product);
	let ready = $derived(data.checklist.every((point) => point.ok));
	let colors = $derived([...new Set(data.variants.map((variant) => variant.color))]);
	const keep = () => ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) => update({ reset: false });
</script>

<div class="stack">
	<p><a href="{BASE}/products">Products</a></p>
	<div class="row between">
		<div class="row"><h1>{product.title}</h1><State state={product.state} /></div>
		<a class="btn" href="{BASE}/products/{product.id}/preview"><Eye size={16} /> Preview</a>
	</div>
	<Notice {form} />

	<div class="split">
		<div class="stack">
			<form id="texts" class="card stack" method="POST" action="?/texts" use:enhance={keep}>
				<h2>Texts</h2>
				<div class="cols"><label>Title<input name="title" value={product.title} maxlength="120" required /></label><label>Collection<input name="collection" value={product.collection} maxlength="60" /></label></div>
				<label>Description<textarea name="description" rows="5">{product.description}</textarea></label>
				<div class="cols"><label>Material<textarea name="materials">{product.materials}</textarea></label><label>Care<textarea name="care">{product.care}</textarea></label></div>
				<div class="cols">
					<label>Size guide in cm<textarea name="size_guide" rows="6" placeholder={'Size | Chest | Length\nM | 106 | 71\nL | 112 | 74'}>{product.size_guide}</textarea><span class="faint">One line per size, with | between the numbers. The shop adds inches.</span></label>
					<label>Returns note<textarea name="returns_note" rows="6">{product.returns_note}</textarea></label>
				</div>
				<div><button class="btn primary">Save texts</button></div>
			</form>

			<section id="variants" class="card stack">
				<h2>Variants and prices</h2>
				<form id="variant-form" method="POST" use:enhance={keep}>
					<div class="scroll">
						<table>
							<thead><tr><th>Sell</th><th>Variant</th><th class="r">Cost</th><th>Price, USD</th><th class="r">You keep</th><th>Status</th></tr></thead>
							<tbody>
								{#each data.variants as variant (variant.id)}
									<tr>
										<td><input type="checkbox" name="variant" value={variant.id} checked={variant.included} aria-label="Sell {variant.color} {variant.size}" /></td>
										<td>{variant.color} {variant.size}<br /><span class="faint">{variant.sku}</span></td>
										<td class="r num">{variant.cost === null ? 'unknown' : formatMoney(variant.cost, variant.currency)}</td>
										<td><input class="short" name="price.{variant.id}" inputmode="decimal" value={variant.price === null ? '' : amountText(variant.price)} aria-label="Price of {variant.color} {variant.size}" /></td>
										<td class="r num">{#if variant.contribution !== null}<span class:bad={variant.contribution < 0}>{formatMoney(variant.contribution)}</span><br /><span class="faint">{variant.margin === null ? '' : `${percentText(variant.margin, 1)}%`}</span>{/if}</td>
										<td>{#if variant.issues.length === 0}<span class="good">Ready</span>{:else}{#each variant.issues as issue (issue.key)}<span class="issue warn">{issue.text}</span>{/each}{/if}{#if variant.exception}<span class="faint">Low price allowed: {variant.exception}</span>{/if}</td>
									</tr>
								{/each}
							</tbody>
						</table>
					</div>
					<div class="row under"><button class="btn primary" formaction="?/prices">Save prices</button><button class="btn" formaction="?/variants">Save what sells</button><a href="{BASE}/pricing?product={product.id}">Open the calculator</a></div>
				</form>
				<p class="faint">"You keep" is after item cost and payment fee, with shipping passed on at cost.</p>
				{#each data.variants.filter((variant) => variant.issues.some((issue) => issue.key === 'floor')) as variant (variant.id)}
					<form class="notice warn row end" method="POST" action="?/exception" use:enhance>
						<input type="hidden" name="variant" value={variant.id} />
						<label>Sell {variant.sku} under the margin floor because<input name="reason" required /></label><button class="btn small">Allow it</button>
					</form>
				{/each}
				{#each data.variants.filter((variant) => variant.blank) as variant (variant.id)}
					<form class="row" method="POST" action="?/readyMade" use:enhance>
						<input type="hidden" name="variant" value={variant.id} />
						<label class="check"><input type="checkbox" name="on" checked={variant.readyMade} /> {variant.sku} is a blank. Sell it without a print.</label><button class="btn small">Save</button>
					</form>
				{/each}
				{#if data.missing > 0}<p class="muted">The supplier has {data.missing} more variants. <a href="{BASE}/products/add/{product.source_product_id}">Add them</a></p>{/if}
			</section>

			<section id="images" class="card stack">
				<h2>Pictures</h2>
				{#each data.images as image, index (image.id)}
					<div class="picture">
						<img src="{BASE}/media/{image.file}" alt={image.alt} width="112" height="112" loading="lazy" />
						<form class="stack tight" method="POST" action="?/image" use:enhance={keep}>
							<input type="hidden" name="image" value={image.id} />
							<div class="cols">
								<label>Shows<select name="color"><option value="">Every color</option>{#each colors as color (color)}<option selected={color === image.color}>{color}</option>{/each}</select></label>
								<label>Description for screen readers<input name="alt" value={image.alt} maxlength="250" /></label>
							</div>
							<label class="check"><input type="checkbox" name="rights" checked={image.rights_confirmed === 1} /> We may use this picture</label>
							<div class="row">
								<button class="btn small">Save</button>
								<button class="btn small" name="step" value="up" formaction="?/move" disabled={index === 0} aria-label="Move up"><ArrowUp size={13} /></button>
								<button class="btn small" name="step" value="down" formaction="?/move" disabled={index === data.images.length - 1} aria-label="Move down"><ArrowDown size={13} /></button>
								<button class="btn small danger" formaction="?/remove">Take off</button>
								{#if image.is_sample}<span class="pill info">Sample drawing</span>{/if}
							</div>
						</form>
					</div>
				{:else}<p class="muted">No picture yet.</p>{/each}
				<form class="stack tight" method="POST" action="?/upload" enctype="multipart/form-data" use:enhance>
					<h3>Add pictures</h3>
					<div class="cols">
						<label>JPEG, PNG or WebP, up to 10 MB<input type="file" name="file" accept="image/jpeg,image/png,image/webp" multiple required /></label>
						<label>Shows<select name="color"><option value="">Every color</option>{#each colors as color (color)}<option>{color}</option>{/each}</select></label>
						<label>Description<input name="alt" maxlength="250" /></label>
					</div>
					<label class="check"><input type="checkbox" name="rights" /> We may use this picture</label>
					<div><button class="btn">Upload</button></div>
				</form>
				{#each data.supplierImages as url (url)}
					<form class="row" method="POST" action="?/fetch" use:enhance><input type="hidden" name="url" value={url} /><button class="btn small">Copy from the supplier</button><span class="faint">{url}</span></form>
				{/each}
			</section>

			<details class="card">
				<summary>Price history</summary>
				<div class="scroll"><table><thead><tr><th>When</th><th>SKU</th><th class="r">Before</th><th class="r">After</th><th>Why</th><th>Who</th></tr></thead>
					<tbody>{#each data.history as entry (entry.id)}<tr><td class="num">{showTime(entry.at)}</td><td>{entry.sku}</td><td class="r num">{entry.old_price === null ? 'none' : formatMoney(entry.old_price)}</td><td class="r num">{entry.new_price === null ? 'none' : formatMoney(entry.new_price)}</td><td>{entry.reason}</td><td class="faint">{entry.actor}</td></tr>{:else}<tr><td colspan="6" class="muted">No price was set yet</td></tr>{/each}</tbody></table></div>
			</details>
		</div>

		<aside class="stack side">
			<section class="card stack">
				<h2>{product.state === 'published' ? 'Live checks' : 'Before it can go live'}</h2>
				<ul class="plain checks">
					{#each data.checklist as point (point.key)}
						<li class:open={!point.ok}>{#if point.ok}<Check size={16} class="good" /> <span>{point.text}</span>{:else}<X size={16} class="bad" /> <a href={point.href}>{point.text}</a>{/if}</li>
					{/each}
				</ul>
				{#if product.state !== 'published'}
					<form class="stack tight" method="POST" action="?/publish" use:enhance>
						<button class="btn primary" disabled={!ready}>Publish now</button>
						<details><summary>Publish later</summary><label>Time, UTC<input type="datetime-local" name="at" /></label><button class="btn small" disabled={!ready}>Schedule</button></details>
					</form>
				{/if}
				{#if product.state === 'scheduled'}<p class="muted">Goes live {showTime(product.publish_at)}, if every check still passes.</p>{/if}
				<div class="row">
					{#if product.state === 'published'}<form method="POST" action="?/state" use:enhance><button class="btn small" name="state" value="paused">Pause</button></form>{/if}
					{#if product.state === 'paused' || product.state === 'scheduled' || product.state === 'archived'}<form method="POST" action="?/state" use:enhance><button class="btn small" name="state" value="draft">Back to draft</button></form>{/if}
					{#if product.state !== 'archived'}<form method="POST" action="?/state" use:enhance><button class="btn small danger" name="state" value="archived">Archive</button></form>{/if}
				</div>
			</section>
			<form class="card stack tight" method="POST" action="?/slug" use:enhance={keep}>
				<h2>Web address</h2>
				<label>/products/<input name="slug" value={product.slug} /></label>
				{#if product.published_at !== null}<label class="check"><input type="checkbox" name="confirmed" /> Old links may break</label>{/if}
				<div><button class="btn small">Change</button></div>
			</form>
		</aside>
	</div>
</div>

<style>
	.under {
		margin-top: 0.75rem;
	}
	.issue {
		display: block;
		font-size: 0.78rem;
	}
	.picture {
		display: grid;
		grid-template-columns: 7rem minmax(0, 1fr);
		gap: 1rem;
		padding-bottom: 1rem;
		border-bottom: 1px solid var(--line-soft);
	}
	.picture img {
		width: 7rem;
		height: 7rem;
		object-fit: cover;
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
	}
	.checks li {
		display: grid;
		grid-template-columns: 1.1rem minmax(0, 1fr);
		gap: 0.5rem;
		align-items: start;
		font-size: 0.84rem;
		color: var(--ink-2);
	}
	@media (min-width: 1101px) {
		.side {
			position: sticky;
			top: 1rem;
		}
	}
	@media (max-width: 600px) {
		.picture {
			grid-template-columns: 1fr;
		}
	}
</style>
