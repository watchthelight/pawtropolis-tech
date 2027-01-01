<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import { Download, FileUp } from 'lucide-svelte';

	let { data, form } = $props();
	const BASE = '/dashboard/merch';
	let preview = $derived(form && 'preview' in form ? form.preview : null);
	let done = $derived(form && 'done' in form ? form.done : null);
	let step = $derived(done ? 3 : preview ? 2 : 1);
	let good = $derived(preview?.result ? preview.result.suppliers.reduce((sum, s) => sum + s.created + s.changed + s.unchanged, 0) : 0);
	const FIELD: Record<string, string> = {
		cost: 'Cost', availability: 'Stock', retail: 'Suggested price', currency: 'Currency', sku: 'SKU', color: 'Color', size: 'Size',
		design_ref: 'Design', image_url: 'Picture', shipping_profile: 'Shipping profile', weight_g: 'Weight', origin_country: 'Origin',
		hs_code: 'HS code', lead_days: 'Production days', new: 'New', removed: 'Gone'
	};
</script>

<div class="stack">
	<div class="row between">
		<h1>Import a supplier file</h1>
		<a class="btn small" href="{BASE}/suppliers/import/template" data-sveltekit-reload><Download size={14} /> Empty template</a>
	</div>
	<ol class="steps">
		{#each ['Choose the file', 'Check what changes', 'Done'] as label, index (label)}
			<li class:now={step === index + 1} class:past={step > index + 1}><span>{index + 1}</span>{label}</li>
		{/each}
	</ol>
	<Notice {form} />

	{#if done}
		<section class="card stack">
			{#each done.suppliers as supplier (supplier.id)}
				<h2>{supplier.name}</h2>
				<p>{supplier.created} new variants, {supplier.changed} changed, {supplier.unchanged} unchanged{supplier.removed ? `, ${supplier.removed} gone` : ''}. {supplier.products} products in the file.</p>
				<div class="row">
					<a class="btn primary" href="{BASE}/products/add?supplier={supplier.id}&imported=no">Pick products for the shop</a>
					<a class="btn" href="{BASE}/suppliers/{supplier.id}">See the supplier</a>
				</div>
			{/each}
			{#if done.errors}<p class="notice warn">{done.errors} rows were skipped because of errors.</p>{/if}
			<p class="muted">Nothing is for sale yet. An import never publishes and never changes a price in your shop.</p>
		</section>
	{:else if !preview}
		<form class="card stack" method="POST" action="?/check" enctype="multipart/form-data" use:enhance>
			<label class="drop"><FileUp size={28} /><span>A CSV file, up to 2 MB</span><input type="file" name="file" accept=".csv,text/csv" required /></label>
			<p class="muted">Save an Excel sheet as CSV first. One row is one variant. You see every change before anything is saved.</p>
			<div><button class="btn primary">Check the file</button></div>
		</form>
	{:else}
		<div class="split">
			<div class="stack">
				{#if preview.missing.length > 0}
					<p class="notice bad">Choose a column for: {preview.missing.join(', ')}.</p>
				{:else if preview.result}
					{@const result = preview.result}
					{#if result.seenBefore}<p class="notice warn">This exact file was imported before. Importing it again changes nothing.</p>{/if}
					<section class="card stack">
						<h2>What the import will do</h2>
						{#each result.suppliers as supplier (supplier.storeId + supplier.name)}
							<h3>{supplier.name} <span class="muted">store {supplier.storeId}</span></h3>
							<div class="tiles">
								<p><b>{supplier.created}</b> new</p><p><b>{supplier.changed}</b> changed</p><p><b>{supplier.unchanged}</b> unchanged</p><p class:bad={supplier.removed > 0}><b>{supplier.removed}</b> gone</p>
							</div>
							{#if supplier.lines.length > 0}
								<div class="scroll tall">
									<table>
										<thead><tr><th>SKU</th><th>What</th><th>Before</th><th>After</th></tr></thead>
										<tbody>{#each supplier.lines as line, i (i)}<tr><td>{line.sku}</td><td>{FIELD[line.field] ?? line.field}</td><td class="muted">{line.from ?? ''}</td><td>{line.to ?? ''}</td></tr>{/each}</tbody>
									</table>
								</div>
								{#if supplier.lineCount > supplier.lines.length}<p class="faint">and {supplier.lineCount - supplier.lines.length} more</p>{/if}
							{/if}
						{/each}
					</section>
					{#if result.errorCount > 0}
						<section class="card stack">
							<div class="row between">
								<h2 class="bad">{result.errorCount} {result.errorCount === 1 ? 'problem' : 'problems'}</h2>
								<a class="btn small" href="{BASE}/suppliers/import/errors?file={preview.fileId}" data-sveltekit-reload><Download size={14} /> Save the list</a>
							</div>
							<p class="muted">Rows with a problem are skipped. The others can be imported.</p>
							<div class="scroll tall"><table>
								<thead><tr><th>Line</th><th>Column</th><th>Problem</th></tr></thead>
								<tbody>{#each result.errors as problem, i (i)}<tr><td class="num">{problem.line}</td><td>{problem.column}</td><td>{problem.message}</td></tr>{/each}</tbody>
							</table></div>
						</section>
					{/if}
					<form class="card stack" method="POST" action="?/import" use:enhance>
						<input type="hidden" name="file" value={preview.fileId} />
						{#if preview.fullList}<input type="hidden" name="fullList" value="1" />{/if}
						<p>Product texts you wrote and prices you set stay as they are.</p>
						<div class="row">
							<button class="btn primary" disabled={good === 0}>Import {good} {good === 1 ? 'variant' : 'variants'}</button>
							<a class="btn" href="{BASE}/suppliers/import" data-sveltekit-reload>Take another file</a>
						</div>
					</form>
				{/if}
			</div>

			<form class="card stack tight" method="POST" action="?/map" use:enhance={() => ({ update }) => update({ reset: false })}>
				<h2>Columns</h2>
				<p class="muted">{preview.fileName}. Matched by name. Change what is wrong.</p>
				<input type="hidden" name="file" value={preview.fileId} />
				{#each data.columns as column (column.key)}
					<label>{column.label}{column.required ? ' (needed)' : ''}
						<select name="map.{column.key}">
							<option value="" selected={preview.map[column.key] === undefined}>Not in the file</option>
							{#each preview.header as name, index (index)}
								<option value={index} selected={preview.map[column.key] === index}>{name}{preview.sample[0]?.[index] ? `: ${preview.sample[0][index].slice(0, 28)}` : ''}</option>
							{/each}
						</select>
					</label>
				{/each}
				<label class="check"><input type="checkbox" name="fullList" checked={preview.fullList} /> This is the complete list</label>
				<p class="faint">Tick it only when the file holds everything the supplier offers. What is missing then counts as gone and stops selling.</p>
				<div><button class="btn">Check again</button></div>
			</form>
		</div>
	{/if}
</div>

<style>
	.steps {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		list-style: none;
		margin: 0;
		padding: 0;
		font-size: 0.86rem;
		color: var(--ink-2);
	}
	.steps li {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}
	.steps span {
		display: grid;
		place-items: center;
		width: 1.5rem;
		height: 1.5rem;
		border: 1px solid var(--line-strong);
		border-radius: 50%;
		font-size: 0.78rem;
	}
	.steps .now {
		color: var(--ink);
	}
	.steps .now span {
		background: var(--brand-magenta);
		border-color: var(--brand-magenta);
		color: white;
	}
	.steps .past span {
		background: var(--sage);
		border-color: var(--sage);
		color: var(--on-sage);
	}
	.drop {
		justify-items: center;
		gap: 0.75rem !important;
		padding: 2rem 1rem;
		border: 2px dashed var(--line-strong);
		border-radius: var(--radius-md);
		color: var(--ink) !important;
	}
	.tiles {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(6rem, 1fr));
		gap: 0.5rem;
	}
	.tiles p {
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.5rem 0.75rem;
		font-size: 0.82rem;
	}
	.tiles b {
		display: block;
		font-size: 1.3rem;
		font-weight: 600;
	}
	.tall {
		max-height: 22rem;
		overflow-y: auto;
	}
</style>
