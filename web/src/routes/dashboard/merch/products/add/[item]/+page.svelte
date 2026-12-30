<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import { formatMoney } from '$lib/shared/merch/money';
	import { showTime } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	const STOCK: Record<string, [string, string]> = { available: ['Available', 'good'], unavailable: ['Not available', 'bad'], unknown: ['Unknown', 'warn'] };
</script>

<div class="stack">
	<p><a href="{BASE}/products/add?supplier={data.item.supplier_id}">Back to the catalog</a></p>
	<h1>{data.item.title}</h1>
	<Notice {form} />
	<div class="split">
		<form class="card stack" method="POST" use:enhance>
			<h2>Choose the variants</h2>
			<div class="scroll">
				<table>
					<thead><tr><th></th><th>Variant</th><th>SKU</th><th>Stock</th><th class="r">Cost</th><th class="r">Suggested price</th><th>Design</th></tr></thead>
					<tbody>
						{#each data.variants as variant (variant.id)}
							{@const [label, tone] = variant.removed_at ? ['Gone', 'bad'] : (STOCK[variant.availability] ?? STOCK.unknown!)}
							<tr>
								<td><input type="checkbox" name="variant" value={variant.id} checked={variant.listed === 1 || (variant.removed_at === null && variant.availability !== 'unavailable')} disabled={variant.removed_at !== null || variant.listed === 1} aria-label="Choose {variant.color} {variant.size}" /></td>
								<td>{variant.color} {variant.size}{#if variant.listed}<br /><span class="faint">already in your shop</span>{/if}</td>
								<td>{variant.sku}</td>
								<td class={tone}>{label}</td>
								<td class="r num">{variant.cost === null ? 'unknown' : formatMoney(variant.cost, variant.currency)}</td>
								<td class="r num muted">{variant.retail === null ? '' : formatMoney(variant.retail, variant.currency)}</td>
								<td>{#if variant.design_ref}{variant.design_ref}{:else if data.item.kind === 'blank'}none{:else}<span class="warn">Print file missing</span>{/if}</td>
							</tr>
						{/each}
					</tbody>
				</table>
			</div>
			<div class="row"><button class="btn primary">{data.item.product_id ? 'Add to the product' : 'Save a private draft'}</button><span class="muted">Only you can see a draft.</span></div>
		</form>
		<aside class="card">
			<dl class="facts">
				<dt>Supplier</dt><dd>{data.item.supplier_name}</dd>
				<dt>Item</dt><dd>{data.item.external_id}</dd>
				<dt>Kind</dt><dd>{data.item.kind === 'blank' ? 'Blank, without a print' : 'With your design'}</dd>
				{#if data.item.print_provider}<dt>Made by</dt><dd>{data.item.print_provider}</dd>{/if}
				<dt>Checked</dt><dd>{showTime(data.item.checked_at)}</dd>
			</dl>
			{#if data.item.description}<p class="muted">{data.item.description}</p>{/if}
		</aside>
	</div>
</div>
