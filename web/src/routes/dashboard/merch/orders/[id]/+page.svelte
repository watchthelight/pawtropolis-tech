<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { enhance } from '$app/forms';
	import Notice from '$lib/components/merch/Notice.svelte';
	import State from '$lib/components/merch/State.svelte';
	import { countryName } from '$lib/shared/merch/countries';
	import { amountText, formatMoney, percentText } from '$lib/shared/merch/money';
	import { showDate, showTime, stateLabel } from '$lib/shared/merch/labels';

	let { data, form } = $props();
	let order = $derived(data.order);
	const BASE = '/dashboard/merch';
	const HAS_SUPPLIER = ['submitted', 'in_production', 'partly_shipped', 'shipped', 'delivered', 'attention'];
	const SENT = ['partly_shipped', 'shipped', 'delivered', 'attention'];
	/** What a supplier needs to make and send a package, and nothing about prices or the customer's mail. */
	const slip = (pack: (typeof data.packages)[number]) =>
		[
			`Reference: ${pack.external_ref}`,
			`Shipping: ${pack.method_label}`,
			'',
			...pack.lines.map((line) => `${line.quantity} x ${line.item.title}, ${line.item.color} ${line.item.size}\n    SKU ${line.item.sku}, item ${line.item.sourceProductId}, variant ${line.item.sourceVariantId}${line.item.designRef ? `, print file ${line.item.designRef} revision ${line.item.designRevision}` : ''}`),
			'',
			...[data.address.name, data.address.line1, data.address.line2, [data.address.city, data.address.region, data.address.postcode].filter(Boolean).join(' '), countryName(order.country), data.address.phone].filter(Boolean)
		].join('\n');
</script>

<div class="stack">
	<p><a href="{BASE}/orders">Orders</a></p>
	<div class="row between">
		<div class="row"><h1>{order.number}</h1><State state={order.paymentState} />{#if order.paidAt}<State state={data.fulfillment} />{/if}{#if order.isTest}<span class="pill warn">Test order</span>{/if}</div>
		<a class="btn small" href={data.link} target="_blank" rel="noreferrer">What the customer sees</a>
	</div>
	<Notice {form} />
	{#if order.hold}
		<form class="notice bad row between" method="POST" action="?/release" use:enhance><span>On hold: {order.hold}. Nothing is sent to a supplier.</span>{#if order.paidAt}<button class="btn small">Lift the hold</button>{/if}</form>
	{/if}

	<div class="split">
		<div class="stack">
			{#each data.packages as pack (pack.id)}
				<section class="card stack">
					<div class="row between"><h2>Package {pack.position}: {pack.supplier_name}</h2><State state={pack.state} /></div>
					{#if pack.attention_reason}<p class="notice bad">{pack.attention_reason}</p>{/if}
					<div class="scroll"><table>
						<thead><tr><th></th><th>Item</th><th class="r">Count</th><th class="r">Sold at</th><th class="r">Cost then</th></tr></thead>
						<tbody>{#each pack.lines as line (line.id)}<tr>
							<td>{#if line.item.image}<img class="thumb" src="{BASE}/media/{line.item.image}" alt="" />{/if}</td>
							<td>{line.item.title}, {line.item.color} {line.item.size}<br /><span class="faint">{line.item.sku}{line.item.designRef ? `, design ${line.item.designRef} revision ${line.item.designRevision}` : ''}</span></td>
							<td class="r num">{line.quantity}</td><td class="r num">{formatMoney(line.unit_price)}</td>
							<td class="r num">{formatMoney(line.unit_cost)}{#if line.cost_currency !== 'USD'}<br /><span class="faint">{formatMoney(line.unit_cost_original, line.cost_currency)} at {line.fx_rate}</span>{/if}</td>
						</tr>{/each}</tbody>
					</table></div>
					<dl class="facts">
						<dt>Shipping</dt><dd>{pack.method_label}, {formatMoney(pack.shipping_charged)}{pack.duties === 'recipient' ? '. The customer pays import charges' : pack.duties === 'prepaid' ? '. Import charges are prepaid' : ''}</dd>
						<dt>Expected</dt><dd>{showDate(pack.delivery_from)} to {showDate(pack.delivery_to)}</dd>
						<dt>Our reference</dt><dd>{pack.external_ref}</dd>
						{#if pack.supplier_order_id}<dt>Supplier's number</dt><dd>{pack.supplier_order_id}</dd>{/if}
					</dl>

					{#if pack.state === 'ready'}
						{#if pack.problem}<p class="notice warn">{pack.problem}</p>
						{:else if pack.automatic}
							<form method="POST" action="?/approve" use:enhance><input type="hidden" name="package" value={pack.id} /><button class="btn primary">Send to {pack.supplier_name}</button></form>
						{:else}
							<p class="muted">Order these items at {pack.supplier_name} with the reference above, then enter the number you get.</p>
							<pre class="slip" aria-label="Order for {pack.supplier_name}">{slip(pack)}</pre>
							<div><button type="button" class="btn small" onclick={() => navigator.clipboard.writeText(slip(pack))}>Copy it</button></div>
						{/if}
					{/if}
					{#if pack.state === 'attention' || (pack.state === 'ready' && !pack.automatic && !pack.problem)}
						<form class="row end" method="POST" action="?/manual" use:enhance><input type="hidden" name="package" value={pack.id} /><label>Supplier's order number<input name="supplierOrder" required /></label><button class="btn">Save the number</button></form>
					{/if}

					{#each pack.shipments as shipment (shipment.id)}
						<form class="row between ship" method="POST" action="?/shipment" use:enhance>
							<input type="hidden" name="shipment" value={shipment.id} />
							<span>{shipment.carrier} {#if shipment.tracking_url}<a href={shipment.tracking_url} target="_blank" rel="noreferrer noopener">{shipment.tracking_number}</a>{:else}{shipment.tracking_number}{/if}<br /><span class="faint">sent {showDate(shipment.shipped_at)}{shipment.covers_all ? '' : ', a part of the package'}</span></span>
							<span class="row"><State state={shipment.state} /><select name="state" aria-label="New state of the shipment">{#each ['shipped', 'delayed', 'delivered', 'returned', 'lost'] as state (state)}<option value={state} selected={state === shipment.state}>{stateLabel(state)}</option>{/each}</select><button class="btn small">Set</button></span>
						</form>
					{/each}

					{#if HAS_SUPPLIER.includes(pack.state)}
						<details><summary>Add tracking</summary>
							<form class="stack tight" method="POST" action="?/ship" use:enhance>
								<input type="hidden" name="package" value={pack.id} />
								<div class="cols"><label>Carrier<input name="carrier" required /></label><label>Tracking number<input name="number" required /></label><label>Link<input name="url" type="url" placeholder="https://" /></label></div>
								<label class="check"><input type="checkbox" name="coversAll" checked /> Everything in this package is in it</label>
								<div><button class="btn small">Save the shipment</button></div>
							</form>
						</details>
						<details><summary>Enter what the supplier charged</summary>
							<form class="stack tight" method="POST" action="?/costs" use:enhance>
								<input type="hidden" name="package" value={pack.id} /><input type="hidden" name="key" value={data.refundKey} />
								<div class="cols">{#each data.invoiceKinds as kind (kind.key)}<label>{kind.label}, total<input name={kind.key} inputmode="decimal" /></label>{/each}<label>Currency<input name="currency" value="USD" maxlength="3" /></label></div>
								<div class="cols"><label>Invoice number<input name="receipt" required /></label><label>Note, needed for a correction<input name="reason" /></label></div>
								<p class="faint">Leave a field empty when the invoice says nothing about it.</p>
								<div><button class="btn small">Save the costs</button></div>
							</form>
						</details>
					{/if}
					{#if pack.supplier_order_id && SENT.includes(pack.state)}
						<details><summary>The supplier sends it again</summary>
							<form class="stack tight" method="POST" action="?/replace" use:enhance>
								<input type="hidden" name="package" value={pack.id} />
								<div class="cols"><label>Number of the replacement<input name="supplierOrder" required /></label><label>What it costs us, USD<input name="cost" inputmode="decimal" placeholder="0.00" /></label><label>Receipt<input name="receipt" /></label><label>Why<input name="reason" required /></label></div>
								<p class="faint">It adds a cost to this order and no sale. The customer pays nothing.</p>
								<div><button class="btn small">Save the replacement</button></div>
							</form>
						</details>
					{/if}
					{#if pack.next.length > 0}
						<details><summary>More</summary>
							<div class="stack tight">
								{#if pack.canAsk && pack.state !== 'ready'}<form method="POST" action="?/refresh" use:enhance><input type="hidden" name="package" value={pack.id} /><button class="btn small">Ask the supplier for news</button></form>{/if}
								<form class="row end" method="POST" action="?/state" use:enhance>
									<input type="hidden" name="package" value={pack.id} />
									<label>Set the state by hand<select name="state">{#each pack.next.filter((s) => s !== 'cancelled') as state (state)}<option value={state}>{stateLabel(state)}</option>{/each}</select></label>
									<label>Why<input name="reason" /></label><button class="btn small">Set</button>
								</form>
								{#if pack.next.includes('cancelled')}<form method="POST" action="?/cancel" use:enhance><input type="hidden" name="package" value={pack.id} /><button class="btn small danger">Cancel this package</button> <span class="faint">{pack.stop} This does not send money back.</span></form>{/if}
							</div>
						</details>
					{/if}
				</section>
			{/each}

			<section class="card stack">
				<div class="row between"><h2>What this order earned</h2><State state={data.settlement} /></div>
				<div class="scroll"><table>
					<thead><tr><th>When</th><th>What</th><th>Kind</th><th>Source</th><th class="r">Amount</th><th class="r">Counts</th></tr></thead>
					<tbody>{#each data.entries as entry (entry.id)}<tr class:old={entry.counts === 0 && entry.amount !== 0}>
						<td class="num">{showTime(entry.occurred_at)}</td>
						<td>{entry.label}{#if entry.package_id !== null}<span class="faint">, package {data.packages.find((pack) => pack.id === entry.package_id)?.position}</span>{/if}{#if entry.reason}<br /><span class="faint">{entry.reason}</span>{/if}</td>
						<td>{entry.basis === 'estimate' ? 'Estimate' : entry.basis === 'actual' ? 'Confirmed' : 'Charged'}</td>
						<td class="faint">{entry.source}{entry.receipt_ref ? `, ${entry.receipt_ref}` : ''}{entry.original_currency && entry.original_currency !== 'USD' ? `, ${formatMoney(entry.original_amount ?? 0, entry.original_currency)} at ${entry.fx_rate}` : ''}</td>
						<td class="r num">{formatMoney(entry.amount)}</td><td class="r num">{entry.counts === 0 && entry.amount !== 0 ? 'replaced' : formatMoney(entry.counts)}</td>
					</tr>{:else}<tr><td colspan="6" class="muted">Nothing is booked before the payment.</td></tr>{/each}</tbody>
				</table></div>
				{#if data.breakdown.length > 1}
					<h3>Per item</h3>
					<div class="scroll"><table><thead><tr><th>Item</th><th class="r">Net sales</th><th class="r">Costs</th><th class="r">You keep</th></tr></thead>
						<tbody>{#each data.breakdown as line (line.key)}<tr><td>{line.label}</td><td class="r num">{formatMoney(line.netSales)}</td><td class="r num">{formatMoney(line.variableCosts)}</td><td class="r num">{formatMoney(line.contribution)}</td></tr>{/each}</tbody></table></div>
				{/if}
				<details><summary>Book a supplier credit or another cost</summary>
					<form class="stack tight" method="POST" action="?/adjust" use:enhance>
						<div class="cols"><label>What<select name="kind"><option value="supplier_credit">Credit from the supplier</option><option value="other_cost">Other cost of this order</option></select></label><label>Amount, USD<input name="amount" inputmode="decimal" required /></label><label>Why<input name="reason" required /></label><label>Receipt<input name="receipt" required /></label></div>
						<div><button class="btn small">Save</button></div>
					</form>
				</details>
			</section>
		</div>

		<aside class="stack">
			<section class="card stack tight">
				<h2>Money</h2>
				<dl class="money">
					<dt>Items</dt><dd>{formatMoney(order.merchandise)}</dd>
					{#if order.discount}<dt>Discount</dt><dd>-{formatMoney(order.discount)}</dd>{/if}
					<dt>Shipping</dt><dd>{formatMoney(order.shipping)}</dd>
					<dt>Tax{order.taxIncluded ? ', inside the prices' : ''}</dt><dd>{formatMoney(order.tax)}</dd>
					<dt class="line">Customer paid</dt><dd class="line">{order.paidAt ? formatMoney(order.total) : `${formatMoney(order.total)} open`}</dd>
				</dl>
				{#if order.paidAt}
					<p><span class="muted">You keep</span><br /><span class="big" class:bad={data.totals.contribution < 0}>{formatMoney(data.totals.contribution)}</span> <span class="muted">{data.totals.margin === null ? 'N/A' : `${percentText(data.totals.margin)}%`}</span></p>
				{/if}
			</section>
			<section class="card stack tight">
				<h2>Ship to</h2>
				<address>{data.address.name}<br />{data.address.line1}{#if data.address.line2}<br />{data.address.line2}{/if}<br />{data.address.city}{data.address.region ? `, ${data.address.region}` : ''} {data.address.postcode}<br />{countryName(order.country)}{#if data.address.phone}<br />{data.address.phone}{/if}</address>
				<p class="muted">{order.email}</p>
				<p class="faint">Placed {showTime(order.createdAt)}, paid {showTime(order.paidAt)}</p>
			</section>
			{#if order.paidAt}
				<section class="card stack tight">
					<h2>Refund</h2>
					{#each data.refunds as refund (refund.id)}<p class="muted">{formatMoney(refund.merchandise + refund.shipping + refund.tax)}, {refund.state}, {showDate(refund.created_at)}. {refund.reason}</p>{/each}
					{#if data.refundable.merchandise + data.refundable.shipping + data.refundable.tax > 0}
						<details><summary>Send money back</summary>
							<form class="stack tight" method="POST" action="?/refund" use:enhance>
								<input type="hidden" name="key" value={data.refundKey} />
								<label>Items, up to {amountText(data.refundable.merchandise)}<input name="merchandise" inputmode="decimal" /></label>
								<label>Shipping, up to {amountText(data.refundable.shipping)}<input name="shipping" inputmode="decimal" /></label>
								<label>Tax, up to {amountText(data.refundable.tax)}<input name="tax" inputmode="decimal" /></label>
								<label>Why<input name="reason" required /></label>
								<label class="check"><input type="checkbox" name="sure" required /> Send it to the customer</label>
								{#each data.packages as pack (pack.id)}<p class="faint">Package {pack.position}: {pack.stop}</p>{/each}
								<p class="faint">Production and card fees do not come back by themselves.</p>
								<div><button class="btn small danger">Refund</button></div>
							</form>
						</details>
					{:else}<p class="muted">Everything went back.</p>{/if}
				</section>
			{/if}
		</aside>
	</div>
</div>

<style>
	.ship {
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		padding: 0.6rem 0.75rem;
		font-size: 0.86rem;
	}
	.ship select {
		width: auto;
	}
	.old td {
		color: var(--ink-3);
		text-decoration: line-through;
		text-decoration-color: var(--line-strong);
	}
	address {
		font-style: normal;
		font-size: 0.88rem;
	}
	.money {
		display: grid;
		grid-template-columns: 1fr auto;
		gap: 0.25rem 1rem;
		margin: 0;
		font-size: 0.86rem;
		font-variant-numeric: tabular-nums;
	}
	.money dt {
		color: var(--ink-2);
	}
	.money dd {
		margin: 0;
		text-align: right;
	}
	.line {
		border-top: 1px solid var(--line);
		padding-top: 0.3rem;
	}
</style>
