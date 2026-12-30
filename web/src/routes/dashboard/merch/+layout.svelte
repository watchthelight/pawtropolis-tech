<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import '$lib/components/merch/merch.css';
	import { page } from '$app/stores';
	import { ExternalLink } from 'lucide-svelte';

	let { data, children } = $props();

	const ROOT = '/dashboard/merch';
	const TABS = [
		['', 'Overview'],
		['/suppliers', 'Suppliers'],
		['/products', 'Products'],
		['/pricing', 'Pricing'],
		['/orders', 'Orders'],
		['/earnings', 'Earnings'],
		['/shipping', 'Shipping'],
		['/settings', 'Settings']
	] as const;
	let path = $derived($page.url.pathname);
	const isOn = (tab: string) => (tab === '' ? path === ROOT : path.startsWith(ROOT + tab));
	let urgent = $derived(data.tasks.filter((task) => task.tone !== 'info').length);
</script>

<svelte:head><title>Merch | Pawtropolis</title></svelte:head>

<div class="merch">
	<div class="top">
		<nav aria-label="Merch">
			{#each TABS as [href, label] (href)}
				<a class="tab" class:on={isOn(href)} aria-current={isOn(href) ? 'page' : undefined} href={ROOT + href}>
					{label}{#if href === '' && urgent > 0}<span class="count" aria-label="{urgent} open tasks">{urgent}</span>{/if}
				</a>
			{/each}
		</nav>
		<div class="row">
			{#if data.mode === 'test'}<span class="pill warn">Test shop, no real money</span>{/if}
			<a class="btn small" href={data.shop} target="_blank" rel="noreferrer">Open shop <ExternalLink size={13} /></a>
		</div>
	</div>
	{@render children()}
</div>

<style>
	.top {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		align-items: center;
		gap: 0.75rem;
		border-bottom: 1px solid var(--line);
		margin-bottom: 1.25rem;
	}
	nav {
		display: flex;
		overflow-x: auto;
		max-width: 100%;
		scrollbar-width: none;
	}
	.tab {
		padding: 0.6rem 0.8rem;
		font-size: 0.88rem;
		color: var(--ink-2);
		text-decoration: none;
		white-space: nowrap;
		border-bottom: 3px solid transparent;
		margin-bottom: -1px;
	}
	.tab:hover {
		color: var(--ink);
	}
	.tab.on {
		color: var(--ink);
		border-bottom-color: var(--brand-magenta);
	}
	.count {
		margin-left: 0.4rem;
		padding: 0 0.4rem;
		border-radius: var(--radius-pill);
		background: var(--warn);
		color: var(--void);
		font-size: 0.72rem;
		font-weight: 600;
	}
	.top .row {
		padding-bottom: 0.4rem;
	}
</style>
