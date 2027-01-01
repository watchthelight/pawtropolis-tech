<script lang="ts">
	import { onMount } from 'svelte';
	import { applyTheme } from '$lib/stores/theme';
	import { getStoredMode, applyMode, applyStoredAppearance } from '$lib/stores/appearance';
	import { connect, disconnect, onReconnect, offReconnect, subscribe, unsubscribe } from '$lib/stores/sse.svelte';
	import { startMonitoring, stopMonitoring } from '$lib/stores/bot-status.svelte';
	import { initViewport, getIsMobile } from '$lib/stores/viewport.svelte';
	import { afterNavigate, goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/stores';
	import type { SSEEvent } from '$lib/types/events';
	import Nav from '$lib/components/layout/Nav.svelte';
	import ConnectionIndicator from '$lib/components/layout/ConnectionIndicator.svelte';
	import LegacyFab from '$lib/components/layout/LegacyFab.svelte';
	import ThemePanel from '$lib/components/layout/ThemePanel.svelte';
	import { initAppearance } from '$lib/stores/appearanceStore.svelte';
	import Lightbox from '$lib/components/feedback/Lightbox.svelte';
	import MobileDesktopOnly from '$lib/components/feedback/MobileDesktopOnly.svelte';
	import { getToasts, dismissToast } from '$lib/stores/toast.svelte';

	let { data, children } = $props();
	let user = $derived(data.user);
	let isArtist = $derived(data.isArtist ?? false);
	let canMerch = $derived(data.canMerch ?? false);

	// Tier change toast
	const TIER_LABELS: Record<string, string> = {
		owner: 'Owner / Dev', cm: 'Community Manager', cdl: 'Community Dev Lead',
		sa: 'Senior Administrator', admin: 'Administrator', sm: 'Senior Moderator',
		mod: 'Moderator', jm: 'Junior Moderator', gk: 'Gatekeeper', viewer: 'Mod Team'
	};
	let tierToast = $state<string | null>(null);
	let tierToastTimer: ReturnType<typeof setTimeout> | undefined;

	// Sidebar collapse state — persisted to localStorage
	let sidebarCollapsed = $state(false);
	let appearancePanelOpen = $state(false);
	onMount(() => {
		sidebarCollapsed = localStorage.getItem('sidebar-collapsed') === '1';
		initViewport();
		applyMode(getStoredMode());
		applyStoredAppearance();
		initAppearance();
	});
	function toggleSidebar() {
		sidebarCollapsed = !sidebarCollapsed;
		localStorage.setItem('sidebar-collapsed', sidebarCollapsed ? '1' : '0');
	}

	// Mobile drawer
	let isMobile = $derived(getIsMobile());
	let drawerOpen = $state(false);
	let isReviewsRoute = $derived(
		$page.url.pathname === '/dashboard/reviews' ||
		$page.url.pathname.startsWith('/dashboard/reviews/')
	);
	let isHomeRoute = $derived($page.url.pathname === '/dashboard');
	let isArtRoute = $derived(
		$page.url.pathname === '/dashboard/art' ||
		$page.url.pathname.startsWith('/dashboard/art/')
	);
	// Orders have to be handled from a phone too.
	let isMerchRoute = $derived($page.url.pathname === '/dashboard/merch' || $page.url.pathname.startsWith('/dashboard/merch/'));
	let showMobileGate = $derived(isMobile && !isReviewsRoute && !isHomeRoute && !isMerchRoute && !(isArtRoute && isArtist));

	afterNavigate(() => { drawerOpen = false; });

	$effect(() => {
		if (typeof document === 'undefined') return;
		document.body.classList.toggle('drawer-open', isMobile && drawerOpen);
	});

	// Swipe navigation between pages (mobile only)
	const TIER_ORDER = ['owner','cm','cdl','sa','admin','sm','mod','jm','gk','viewer','none'];
	const NAV_ITEMS = [
		{ href: '/dashboard',          minTier: 'gk' },
		{ href: '/dashboard/reviews',  minTier: 'gk' },
		{ href: '/dashboard/stats',    minTier: 'gk' },
		{ href: '/dashboard/modmail',  minTier: 'gk' },
		{ href: '/dashboard/tickets',  minTier: 'viewer' },
		{ href: '/dashboard/pulse',    minTier: 'mod' },
		{ href: '/dashboard/quality',  minTier: 'mod' },
		{ href: '/dashboard/heatmap',  minTier: 'sm' },
		{ href: '/dashboard/art',      minTier: 'sm' },
		{ href: '/dashboard/config',   minTier: 'admin' },
		{ href: '/dashboard/audit',    minTier: 'admin' },
		{ href: '/dashboard/system',   minTier: 'owner' },
		{ href: '/handbook',           minTier: 'none' },
	] as const;

	function hasMinTier(userTier: string, minTier: string): boolean {
		const ui = TIER_ORDER.indexOf(userTier);
		const mi = TIER_ORDER.indexOf(minTier);
		return ui !== -1 && mi !== -1 && ui <= mi;
	}

	let visiblePages = $derived(NAV_ITEMS.filter(n =>
		n.minTier === 'none' ||
		hasMinTier(user.tier, n.minTier) ||
		(n.href === '/dashboard/art' && isArtist)
	).map(n => n.href));

	let touchStartX = 0;
	let touchStartY = 0;

	function onTouchStart(e: TouchEvent) {
		touchStartX = e.touches[0].clientX;
		touchStartY = e.touches[0].clientY;
	}

	function onTouchEnd(e: TouchEvent) {
		if (!isMobile) return;
		const dx = e.changedTouches[0].clientX - touchStartX;
		const dy = e.changedTouches[0].clientY - touchStartY;
		// Only trigger on deliberate horizontal swipes (> 100px, angle < 25°)
		if (Math.abs(dx) < 100 || Math.abs(dy) > Math.abs(dx) * 0.47) return;

		const currentPath = $page.url.pathname;
		// On mobile, only swipe between home and reviews
		const swipeTargets = isMobile
			? visiblePages.filter(href => href === '/dashboard' || href === '/dashboard/reviews')
			: visiblePages;
		// Match current page to its base nav item
		const currentIdx = swipeTargets.findIndex(href =>
			href === currentPath || (href !== '/dashboard' && currentPath.startsWith(href + '/'))
		);
		if (currentIdx === -1) return;

		const nextIdx = dx < 0 ? currentIdx + 1 : currentIdx - 1;
		if (nextIdx >= 0 && nextIdx < swipeTargets.length) {
			goto(swipeTargets[nextIdx]);
		}
	}

	$effect(() => {
		applyTheme(user.accentColor, user.avatarUrl, user.id);
	});

	// Refresh Discord profile data once per browser session
	$effect(() => {
		if (typeof sessionStorage === 'undefined') return;
		if (sessionStorage.getItem('profileRefreshed')) return;
		sessionStorage.setItem('profileRefreshed', '1');

		fetch('/api/refresh-session')
			.then((r) => r.json())
			.then((result) => {
				if (result.changed) {
					applyTheme(result.accentColor || user.accentColor, user.avatarUrl);
				}
			})
			.catch(() => {}); // silent on failure
	});

	// Live tier expansion — refresh session and reload on role change
	function onRoleChanged(_event: SSEEvent) {
		const oldTier = user.tier;
		fetch('/api/refresh-session')
			.then((r) => r.json())
			.then((result) => {
				if (result.tierChanged) {
					const label = TIER_LABELS[result.tier] ?? result.tier;
					const TIER_ORDER = ['owner','cm','cdl','sa','admin','sm','mod','jm','gk','viewer','none'];
					const promoted = TIER_ORDER.indexOf(result.tier) < TIER_ORDER.indexOf(oldTier);
					tierToast = promoted ? `${label} unlocked` : `Role updated to ${label}`;
					if (tierToastTimer) clearTimeout(tierToastTimer);
					tierToastTimer = setTimeout(() => { tierToast = null; }, 3000);
					invalidateAll();
				}
			})
			.catch(() => {});
	}

	onMount(async () => {
		// Request notification permission, then subscribe to push
		if ('Notification' in window && Notification.permission === 'default') {
			await Notification.requestPermission();
		}

		if (
			'Notification' in window &&
			Notification.permission === 'granted' &&
			'PushManager' in window &&
			data.vapidPublicKey
		) {
			try {
				const reg = await navigator.serviceWorker.ready;
				let sub = await reg.pushManager.getSubscription();

				if (!sub) {
					// Convert base64url VAPID key to Uint8Array
					const raw = atob(data.vapidPublicKey.replace(/-/g, '+').replace(/_/g, '/'));
					const key = new Uint8Array(raw.length);
					for (let i = 0; i < raw.length; i++) key[i] = raw.charCodeAt(i);

					sub = await reg.pushManager.subscribe({
						userVisibleOnly: true,
						applicationServerKey: key
					});
				}

				// Send subscription to server (upsert)
				await fetch('/api/push/subscribe', {
					method: 'POST',
					headers: { 'Content-Type': 'application/json' },
					body: JSON.stringify({ subscription: sub.toJSON() })
				});
			} catch (err) {
				console.warn('[Push] Subscription failed:', err);
			}
		}
	});

	$effect(() => {
		const refreshOnReconnect = () => invalidateAll();
		connect();
		startMonitoring();
		subscribe('role:changed', onRoleChanged);
		onReconnect(refreshOnReconnect);
		return () => {
			offReconnect(refreshOnReconnect);
			unsubscribe('role:changed', onRoleChanged);
			stopMonitoring();
			disconnect();
		};
	});
</script>

{#if isMobile}
	<header class="mobile-header">
		<button class="mobile-menu-btn" onclick={() => drawerOpen = !drawerOpen} aria-label="Menu">
			<span class="menu-line" class:menu-open={drawerOpen}></span>
			<span class="menu-line" class:menu-open={drawerOpen}></span>
			<span class="menu-line" class:menu-open={drawerOpen}></span>
		</button>
		<img src="/paw-logo.png" alt="" class="mobile-logo" />
		<ConnectionIndicator />
	</header>
{/if}

<div class="layout-root">
	<aside
		class="sidebar-aside"
		class:sidebar-aside-collapsed={!isMobile && sidebarCollapsed}
		class:sidebar-mobile={isMobile}
		class:sidebar-mobile-open={isMobile && drawerOpen}
	>
		<Nav {user} {isArtist} {canMerch} collapsed={!isMobile && sidebarCollapsed} mobileOnly={isMobile} onOpenAppearance={() => (appearancePanelOpen = true)} />
	</aside>

	{#if isMobile && drawerOpen}
		<div class="drawer-backdrop" role="presentation" onclick={() => drawerOpen = false}></div>
	{/if}

	{#if !isMobile}
		<!-- Edge toggle on the divider -->
		<button
			class="edge-toggle"
			class:edge-toggle-collapsed={sidebarCollapsed}
			onclick={toggleSidebar}
			title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
			aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
		>
			<span class="edge-arrow" class:edge-arrow-flipped={sidebarCollapsed}>&#9666;</span>
		</button>
	{/if}

	<!-- svelte-ignore a11y_no_static_element_interactions -->
	<main
		class="min-w-0 flex-1 p-6 max-md:px-3 max-md:pb-3 max-md:pt-[calc(var(--mobile-header-h)+0.5rem)]"
		ontouchstart={isMobile ? onTouchStart : undefined}
		ontouchend={isMobile ? onTouchEnd : undefined}
	>
		{#if showMobileGate}
			<MobileDesktopOnly />
		{:else}
			{@render children()}
		{/if}
	</main>

	{#if tierToast}
		<div class="tier-toast">{tierToast}</div>
	{/if}
</div>

<Lightbox />

<LegacyFab />
<ThemePanel bind:open={appearancePanelOpen} />

<!-- Toast notifications -->
{#if getToasts().length > 0}
	<div class="toast-container">
		{#each getToasts() as toast (toast.id)}
			<button class="toast toast-{toast.type}" onclick={() => dismissToast(toast.id)}>
				{toast.message}
			</button>
		{/each}
	</div>
{/if}

<style>
	.layout-root {
		display: flex;
		min-height: var(--vh-full);
		/* Transparent so the fixed starfield drifts behind the content gaps. */
		background: transparent;
		position: relative;
	}

	/* ── Desktop sidebar ── */
	.sidebar-aside {
		position: sticky;
		top: 0;
		height: 100vh;
		width: 15rem;
		flex-shrink: 0;
		overflow-y: auto;
		transition: width 200ms cubic-bezier(0.4, 0, 0.2, 1);
	}

	.sidebar-aside-collapsed {
		width: 3.5rem;
	}

	/* ── Mobile header bar ── */
	.mobile-header {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: var(--mobile-header-h);
		background: var(--void);
		border-bottom: 1px solid var(--line);
		display: flex;
		align-items: center;
		padding: 0 var(--mobile-pad);
		gap: 0.75rem;
		z-index: 50;
	}

	.mobile-logo {
		width: 28px;
		height: 28px;
		filter: drop-shadow(0 2px 8px oklch(50% 0.2 330 / 0.25));
	}

	.mobile-menu-btn {
		display: flex;
		flex-direction: column;
		gap: 4px;
		padding: 8px;
		background: none;
		border: none;
		cursor: pointer;
	}

	.menu-line {
		width: 20px;
		height: 2px;
		background: var(--ink);
		border-radius: 1px;
		transition: transform 200ms var(--ease-smooth), opacity 200ms;
	}

	.menu-line:nth-child(1).menu-open { transform: translateY(6px) rotate(45deg); }
	.menu-line:nth-child(2).menu-open { opacity: 0; }
	.menu-line:nth-child(3).menu-open { transform: translateY(-6px) rotate(-45deg); }

	/* ── Mobile drawer ── */
	.sidebar-mobile {
		position: fixed;
		top: var(--mobile-header-h);
		left: 0;
		bottom: 0;
		width: 16rem;
		height: auto;
		z-index: 40;
		transform: translateX(-100%);
		transition: transform 250ms var(--ease-smooth);
	}

	.sidebar-mobile-open {
		transform: translateX(0);
	}

	.drawer-backdrop {
		position: fixed;
		inset: 0;
		top: var(--mobile-header-h);
		background: oklch(5% 0.01 var(--hue) / 0.6);
		z-index: 35;
		backdrop-filter: blur(2px);
	}

	/* ── Edge toggle — small arrow on the sidebar border ── */
	.edge-toggle {
		position: sticky;
		top: 50%;
		z-index: 10;
		width: 14px;
		height: 40px;
		margin-left: -7px;
		margin-right: -7px;
		align-self: flex-start;
		margin-top: calc(50vh - 20px);
		border: 1px solid var(--line);
		border-radius: var(--radius-pill);
		background: var(--surface);
		color: var(--ink-2);
		cursor: pointer;
		display: flex;
		align-items: center;
		justify-content: center;
		transition: all 150ms;
		opacity: 0;
		flex-shrink: 0;
	}

	.layout-root:hover .edge-toggle,
	.edge-toggle:focus-visible {
		opacity: 1;
	}

	.edge-toggle:hover {
		background: var(--surface-2);
		color: var(--ink);
		border-color: var(--sage);
		box-shadow: var(--shadow-sm);
	}

	.edge-arrow {
		font-size: 0.55rem;
		line-height: 1;
		transition: transform 200ms;
	}

	.edge-arrow-flipped {
		transform: rotate(180deg);
	}

	/* ── Tier change toast ── */
	.tier-toast {
		position: fixed;
		bottom: 2rem;
		left: 50%;
		transform: translateX(-50%);
		padding: 0.75rem 1.5rem;
		border-radius: var(--radius-md);
		background: var(--sage);
		color: var(--void);
		font-size: 0.875rem;
		font-weight: 600;
		box-shadow: 0 4px 24px oklch(0% 0 0 / 0.4);
		z-index: 100;
		animation: toast-in 300ms ease-out, toast-out 300ms ease-in 2.7s forwards;
	}

	@keyframes toast-in {
		from { opacity: 0; transform: translateX(-50%) translateY(1rem); }
		to { opacity: 1; transform: translateX(-50%) translateY(0); }
	}

	@keyframes toast-out {
		from { opacity: 1; transform: translateX(-50%) translateY(0); }
		to { opacity: 0; transform: translateX(-50%) translateY(-0.5rem); }
	}

	/* ── Toast container (shared toast system) ── */
	.toast-container {
		position: fixed;
		bottom: 1.5rem;
		right: 1.5rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
		z-index: 100;
		pointer-events: none;
	}

	.toast {
		pointer-events: auto;
		padding: 0.6rem 1rem;
		border-radius: var(--radius-md);
		font-size: 0.8rem;
		font-weight: 500;
		border: none;
		cursor: pointer;
		box-shadow: 0 4px 16px oklch(0% 0 0 / 0.3);
		animation: toast-slide-in 200ms ease-out;
		text-align: left;
		max-width: 20rem;
	}

	.toast-success {
		background: oklch(30% 0.08 145);
		color: oklch(85% 0.12 145);
	}

	.toast-error {
		background: oklch(30% 0.08 25);
		color: oklch(85% 0.12 25);
	}

	.toast-info {
		background: var(--surface-2);
		color: var(--ink);
		border: 1px solid var(--line-soft);
	}

	@keyframes toast-slide-in {
		from { opacity: 0; transform: translateY(0.5rem); }
		to { opacity: 1; transform: translateY(0); }
	}
</style>
