<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import { amountText, percentText } from '$lib/shared/merch/money';
	import { showDate, showTime } from '$lib/shared/merch/labels';
	import { Check, X } from 'lucide-svelte';

	let { data, form } = $props();
	let s = $derived(data.settings);
	let live = $derived(data.setup.mode === 'live');
	const keep = () => ({ update }: { update: (o: { reset: boolean }) => Promise<void> }) => update({ reset: false });
	const PAGE: Record<string, string> = { shipping: 'Shipping', returns: 'Returns', privacy: 'Privacy', terms: 'Terms', contact: 'Contact' };
	const JOB: Record<string, string> = { submit_package: 'Send a package to its supplier', fetch_fee: 'Read the card fee' };
</script>

<div class="stack">
	<h1>Settings</h1>
	<Notice {form} />
	<div class="split">
		<div class="stack">
			<form class="card stack" method="POST" action="?/switches" use:enhance={keep}>
				<h2>Switches</h2>
				<label class="check"><input type="checkbox" name="checkoutOpen" checked={s.checkoutOpen} /> Customers can order</label>
				<p class="muted">Off: the shop stays readable, and nobody can pay. Orders that exist go on.</p>
				<label class="check"><input type="checkbox" name="automaticOrders" checked={s.automaticOrders} /> Send paid orders to suppliers without asking me</label>
				<p class="muted">Off: every package waits for your click. Leave it off until several real orders went through well.</p>
				{#if !s.automaticOrders}<label class="check"><input type="checkbox" name="sure" /> Yes, orders may cost money without my click</label>{/if}
				<div><button class="btn primary">Save switches</button></div>
			</form>

			<form class="card stack" method="POST" action="?/money" use:enhance={keep}>
				<h2>Fees and margins</h2>
				<div class="cols">
					<label>Card fee, %<input name="feePpm" inputmode="decimal" value={percentText(s.feePpm, 3)} /></label>
					<label>Card fee, fixed, USD<input name="feeFixed" inputmode="decimal" value={amountText(s.feeFixed)} /></label>
					<label>More for foreign cards, %<input name="feeForeignPpm" inputmode="decimal" value={percentText(s.feeForeignPpm, 3)} /></label>
					<label>Packaging per order, USD<input name="packagingCost" inputmode="decimal" value={amountText(s.packagingCost)} /></label>
					<label>Margin floor, %<input name="marginFloorPpm" inputmode="decimal" value={percentText(s.marginFloorPpm, 2)} /></label>
					<label>Target margin, %<input name="marginTargetPpm" inputmode="decimal" value={percentText(s.marginTargetPpm, 2)} /></label>
				</div>
				<p class="muted">These are estimates for new orders. The real fee replaces them once the payment service reports it.</p>
				<div><button class="btn primary">Save</button></div>
			</form>

			<section id="rates" class="card stack">
				<h2>Exchange rates</h2>
				<div class="scroll"><table><thead><tr><th>Currency</th><th class="r">In USD</th><th>From</th><th>Source</th></tr></thead><tbody>{#each data.rates as rate (rate.currency)}<tr><td>{rate.currency}</td><td class="r num">{rate.rate}</td><td class={rate.old ? 'warn' : ''}>{showDate(rate.as_of)}{rate.old ? ', old' : ''}</td><td>{rate.source}</td></tr>{:else}<tr><td colspan="4" class="muted">None. Items that cost another currency cannot be sold.</td></tr>{/each}</tbody></table></div>
				<form class="row end" method="POST" action="?/rate" use:enhance><label>Currency<input class="short" name="currency" maxlength="3" required /></label><label>One is this many USD<input class="short" name="rate" inputmode="decimal" required /></label><label>Day<input type="date" name="asOf" required /></label><label>Source<input name="source" required /></label><button class="btn small">Add</button></form>
			</section>

			<form class="card stack" method="POST" action="?/seller" use:enhance={keep}>
				<h2>Seller</h2>
				<div class="cols"><label>Legal seller name<input name="sellerName" value={s.sellerName} /></label><label>Support e-mail<input name="supportEmail" type="email" value={s.supportEmail} /></label><label>Time zone of the reports<input name="timeZone" value={s.timeZone} /></label></div>
				<div><button class="btn primary">Save</button></div>
			</form>

			<section class="card stack">
				<h2>Shop pages</h2>
				<p class="muted">The texts are drafts until you approve them. A live shop takes no orders before all of them are approved.</p>
				{#each data.pages as name (name)}
					<details><summary>{PAGE[name]} <span class="pill {s.policies[name].approved ? 'good' : 'warn'}">{s.policies[name].approved ? 'Approved' : 'Draft'}</span></summary>
						<form class="stack tight" method="POST" action="?/policy" use:enhance={keep}><input type="hidden" name="page" value={name} /><label>Text, empty line for a new paragraph<textarea name="text" rows="9">{s.policies[name].text}</textarea></label><label class="check"><input type="checkbox" name="approved" checked={s.policies[name].approved} /> I read it and it is right for my shop</label><div><button class="btn small">Save</button></div></form>
					</details>
				{/each}
			</section>

			<section id="jobs" class="card stack">
				<div class="row between"><h2>Background jobs</h2><form method="POST" action="?/jobs" use:enhance><button class="btn small">Run now</button></form></div>
				<ul class="plain">{#each data.jobs as job (job.id)}<li class="row between"><span>{JOB[job.kind]}<br /><span class="faint">{job.last_error ?? `next try ${showTime(job.run_at)}`}</span></span><span class="pill {job.state === 'review' ? 'bad' : ''}">{job.state === 'review' ? 'Waits for you' : job.state}</span></li>{:else}<li class="muted">Nothing is waiting.</li>{/each}</ul>
			</section>

			<section class="card stack">
				<h2>Mails to customers</h2>
				<p class="muted">{live ? 'No mail service is connected. Mails are held here and nobody receives them.' : 'A test shop sends no mail. This is what customers would get.'}</p>
				{#each data.mails as mail (mail.id)}<details><summary>{mail.subject} <span class="faint">{showTime(mail.created_at)}</span></summary><pre>{mail.body}</pre></details>{/each}
			</section>

			<details class="card"><summary>Log of changes</summary>
				<div class="scroll"><table><thead><tr><th>When</th><th>Who</th><th>What</th><th>On</th><th>Detail</th></tr></thead><tbody>{#each data.log as row (row.id)}<tr><td class="num">{showTime(row.at)}</td><td class="faint">{row.actor}</td><td>{row.action}</td><td>{row.entity} {row.entity_id}</td><td class="faint">{row.detail === '{}' ? '' : row.detail.slice(0, 160)}</td></tr>{/each}</tbody></table></div>
			</details>
		</div>

		<aside class="stack">
			<section class="card stack tight">
				<h2>Ready to sell?</h2>
				<ul class="plain checks">
					<li>{#if live}<Check size={16} /> Live shop{:else}<X size={16} /> Test shop. No real money and no real orders{/if}</li>
					<li>{#if data.setup.payments === 'stripe'}<Check size={16} /> Stripe is connected{:else if data.setup.payments}<X size={16} /> Payments are simulated{:else}<X size={16} /> No payment service{/if}</li>
					{#each data.blockers as blocker (blocker)}<li class="bad"><X size={16} /> {blocker}</li>{/each}
					{#if data.blockers.length === 0}<li><Check size={16} /> The checkout is open</li>{/if}
				</ul>
				<p class="faint">Shop address: {data.setup.shop}</p>
			</section>
			{#if data.scenarios.length > 0}
				<form class="card stack tight" method="POST" action="?/scenario" use:enhance={keep}>
					<h2>Sample supplier</h2>
					<p class="muted">Makes Demo North behave in a certain way, so you can see what the shop does.</p>
					<label>Situation<select name="scenario">{#each data.scenarios as option (option.key)}<option value={option.key} selected={option.key === data.scenario}>{option.label}</option>{/each}</select></label>
					<div><button class="btn small">Set</button></div>
				</form>
			{/if}
		</aside>
	</div>
</div>

<style>
	pre {
		white-space: pre-wrap;
		font-family: var(--font-body);
		font-size: 0.86rem;
		color: var(--ink-2);
		border-left: 3px solid var(--line);
		padding-left: 0.85rem;
	}
	.checks li {
		display: grid;
		grid-template-columns: 1.1rem minmax(0, 1fr);
		gap: 0.5rem;
		font-size: 0.86rem;
	}
</style>
