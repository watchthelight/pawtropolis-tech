<script lang="ts">
	import '../app.css';
	import { page } from '$app/stores';
	import { env } from '$env/dynamic/public';
	import CookieConsent from '$lib/components/feedback/CookieConsent.svelte';
	import StaffHead from '$lib/components/layout/StaffHead.svelte';
	import Starfield from '$lib/components/layout/Starfield.svelte';

	let { children } = $props();

	const shopHost = env.PUBLIC_MERCH_ORIGIN ? new URL(env.PUBLIC_MERCH_ORIGIN).host : null;

	// The public /observatory page is intentionally zero-JS and self-themed.
	let showStarfield = $derived($page.url.pathname !== '/observatory');

	// The shop has its own head, look and visitors. Nothing of the dashboard belongs on it.
	let isShop = $derived($page.route.id === '/shop' || ($page.route.id?.startsWith('/shop/') ?? false)
		|| $page.url.host === shopHost);
</script>

{#if isShop}
	{@render children()}
{:else}
	<StaffHead />

	{#if showStarfield}
		<Starfield />
	{/if}

	{@render children()}

	<CookieConsent />
{/if}
