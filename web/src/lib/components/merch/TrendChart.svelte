<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<!-- Net sales and what is kept, per day or per week. One axis: both are dollars. -->
<script lang="ts">
	import { scaleLinear } from 'd3';
	import { formatMoney } from '$lib/shared/merch/money';
	import { daysBetween, shiftDay } from '$lib/shared/merch/days';

	let { days, from, to }: { days: Array<{ day: string; netSales: number; contribution: number }>; from: string; to: string } = $props();

	let width = $state(720);
	const HEIGHT = 230;
	const M = { top: 14, right: 16, bottom: 26, left: 62 };
	let step = $derived(daysBetween(from, to) > 92 ? 7 : 1);
	let points = $derived.by(() => {
		const list: Array<{ day: string; netSales: number; contribution: number }> = [];
		for (let day = from; day <= to && list.length < 800; day = shiftDay(day, step)) {
			const end = shiftDay(day, step);
			const inside = days.filter((entry) => entry.day >= day && entry.day < end);
			list.push({ day, netSales: inside.reduce((sum, d) => sum + d.netSales, 0), contribution: inside.reduce((sum, d) => sum + d.contribution, 0) });
		}
		return list;
	});
	let x = $derived(scaleLinear([0, Math.max(1, points.length - 1)], [M.left, width - M.right]));
	let y = $derived(scaleLinear([Math.min(0, ...points.map((p) => Math.min(p.netSales, p.contribution))), Math.max(1000, ...points.map((p) => p.netSales))], [HEIGHT - M.bottom, M.top]).nice(4));
	const line = (key: 'netSales' | 'contribution') => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(p[key]).toFixed(1)}`).join('');
	const label = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
	const show = (day: string) => label.format(new Date(`${day}T00:00:00Z`));
	let marks = $derived([...new Set([0, Math.floor((points.length - 1) / 3), Math.floor(((points.length - 1) * 2) / 3), points.length - 1])]);
	let at = $state<number | null>(null);
	let point = $derived(at === null ? null : points[at]);
	const find = (px: number) => (at = Math.min(points.length - 1, Math.max(0, Math.round(x.invert(px)))));
	const whole = (cents: number) => `${cents < 0 ? '-' : ''}$${Math.abs(cents / 100).toLocaleString('en-US')}`;
	function keys(event: KeyboardEvent) {
		if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
		event.preventDefault();
		at = Math.min(points.length - 1, Math.max(0, (at ?? points.length) + (event.key === 'ArrowLeft' ? -1 : 1)));
	}
</script>

<div class="chart" bind:clientWidth={width}>
	<div class="legend"><span><i class="s1"></i>Net sales</span><span><i class="s2"></i>You keep</span><span class="faint">{step === 7 ? 'per week' : 'per day'}</span></div>
	<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
	<svg {width} height={HEIGHT} role="img" tabindex="0" aria-label="Net sales and what you keep from {show(from)} to {show(to)}. The table under the chart has the numbers." onpointermove={(e) => find(e.offsetX)} onpointerleave={() => (at = null)} onkeydown={keys} onblur={() => (at = null)}>
		{#each y.ticks(4) as tick (tick)}
			<line x1={M.left} x2={width - M.right} y1={y(tick)} y2={y(tick)} class="grid" class:zero={tick === 0} />
			<text x={M.left - 8} y={y(tick) + 4} text-anchor="end">{whole(tick)}</text>
		{/each}
		{#each marks as i (i)}{#if points[i]}<text x={x(i)} y={HEIGHT - 6} text-anchor={i === 0 ? 'start' : i === points.length - 1 ? 'end' : 'middle'}>{show(points[i].day)}</text>{/if}{/each}
		<path d={line('netSales')} class="l1" /><path d={line('contribution')} class="l2" />
		{#if at !== null && point}
			<line x1={x(at)} x2={x(at)} y1={M.top} y2={HEIGHT - M.bottom} class="cross" />
			<circle cx={x(at)} cy={y(point.netSales)} r="4.5" class="d1" /><circle cx={x(at)} cy={y(point.contribution)} r="4.5" class="d2" />
		{/if}
	</svg>
	{#if at !== null && point}
		<div class="tip" style:left="{Math.min(width - 170, Math.max(0, x(at) + 12))}px">
			<b>{step === 7 ? 'Week of ' : ''}{show(point.day)}</b>
			<span><i class="s1"></i>Net sales <em>{formatMoney(point.netSales)}</em></span><span><i class="s2"></i>You keep <em>{formatMoney(point.contribution)}</em></span>
		</div>
	{/if}
</div>
<details>
	<summary>Numbers as a table</summary>
	<div class="scroll"><table><thead><tr><th>{step === 7 ? 'Week of' : 'Day'}</th><th class="r">Net sales</th><th class="r">You keep</th></tr></thead>
		<tbody>{#each points.filter((p) => p.netSales || p.contribution) as p (p.day)}<tr><td>{p.day}</td><td class="r num">{formatMoney(p.netSales)}</td><td class="r num">{formatMoney(p.contribution)}</td></tr>{:else}<tr><td colspan="3" class="muted">Nothing was sold in this time</td></tr>{/each}</tbody></table></div>
</details>

<style>
	.chart {
		--s1: #338ced;
		--s2: #e76624;
		position: relative;
		min-width: 0;
	}
	:global([data-theme='observatory-light']) .chart {
		--s1: #257de0;
		--s2: #f47230;
	}
	svg {
		display: block;
		max-width: 100%;
		touch-action: pan-y;
	}
	text {
		fill: var(--ink-2);
		font-size: 11px;
		font-variant-numeric: tabular-nums;
	}
	.grid {
		stroke: var(--line-soft);
	}
	.grid.zero {
		stroke: var(--line-strong);
	}
	.cross {
		stroke: var(--ink-3);
	}
	path {
		fill: none;
		stroke-width: 2;
		stroke-linejoin: round;
	}
	.l1 {
		stroke: var(--s1);
	}
	.l2 {
		stroke: var(--s2);
	}
	circle {
		stroke: var(--surface);
		stroke-width: 2;
	}
	.d1 {
		fill: var(--s1);
	}
	.d2 {
		fill: var(--s2);
	}
	i {
		display: inline-block;
		width: 0.7rem;
		height: 0.2rem;
		border-radius: 1px;
		margin-right: 0.4rem;
		vertical-align: middle;
	}
	.s1 {
		background: var(--s1);
	}
	.s2 {
		background: var(--s2);
	}
	.legend {
		display: flex;
		gap: 1.25rem;
		font-size: 0.8rem;
		color: var(--ink-2);
		margin-bottom: 0.4rem;
	}
	.tip {
		position: absolute;
		top: 1.6rem;
		display: grid;
		gap: 0.15rem;
		width: 170px;
		padding: 0.5rem 0.7rem;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-sm);
		background: var(--surface-2);
		font-size: 0.78rem;
		pointer-events: none;
	}
	.tip em {
		float: right;
		font-style: normal;
		font-variant-numeric: tabular-nums;
	}
</style>
