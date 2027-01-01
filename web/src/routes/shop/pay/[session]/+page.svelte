<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { formatMoney } from '$lib/shared/merch/money';
	let { data, form } = $props();
</script>

<div class="panel stack pay">
	<h1>Test payment</h1>
	<p>In the live shop, the payment service's own page is here. This one moves no money and asks for no card.</p>
	{#if form?.message}<p class="note bad" role="alert">{form.message}</p>{/if}
	<dl class="sum"><dt>Order</dt><dd>{data.number}</dd><dt class="total">Amount</dt><dd class="total">{formatMoney(data.amount, data.currency)}</dd></dl>
	<form method="POST" class="stack tight">
		<button class="button main" name="outcome" value="paid">Pay with test money</button>
		<button class="button" name="outcome" value="declined">Let the card be declined</button>
		<button class="button" name="outcome" value="failed">Let a bank payment fail later</button>
		<button class="button" name="outcome" value="expired">Let the payment run out of time</button>
		<button class="button" name="outcome" value="cancel">Go back without paying</button>
	</form>
</div>

<style>
	.pay {
		max-width: 30rem;
		margin-inline: auto;
	}
</style>
