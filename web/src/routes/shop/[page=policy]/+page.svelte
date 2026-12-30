<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { formatMoney } from '$lib/shared/merch/money';
	let { data } = $props();
</script>

<article class="stack">
	<h1>{data.title}</h1>
	{#if data.draft}<p class="note">This text is a draft. It gets its final form before the shop opens.</p>{/if}
	{#each data.text.split(/\n\s*\n/) as paragraph, index (index)}<p class="lines">{paragraph}</p>{/each}
	{#if data.seller && (data.seller.name || data.seller.email)}<p class="panel">{data.seller.name}{#if data.seller.email}<br /><a href="mailto:{data.seller.email}">{data.seller.email}</a>{/if}</p>{/if}
	{#if data.countries.length > 0}
		<div class="panel scroll"><table><thead><tr><th>To</th><th>Shipping from</th><th>Working days in all</th><th>Import charges</th></tr></thead>
			<tbody>{#each data.countries as country (country.name)}<tr><td>{country.name}</td><td class="num">{formatMoney(country.charge)}</td><td class="num">{country.low} to {country.high}</td><td>{country.duties ? 'You may have to pay them on delivery' : 'None expected'}</td></tr>{/each}</tbody></table></div>
	{/if}
</article>

<style>
	article {
		max-width: 46rem;
	}
	.lines {
		white-space: pre-line;
	}
	.scroll {
		overflow-x: auto;
	}
</style>
