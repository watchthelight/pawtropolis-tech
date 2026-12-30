<!-- SPDX-License-Identifier: LicenseRef-ANW-1.0 -->
<script lang="ts">
	import { page } from '$app/stores';
</script>

<div class="panel stack">
	<h1>{$page.status === 404 ? 'Nothing here' : $page.status === 429 ? 'Slow down a little' : 'That did not work'}</h1>
	<p>{$page.status === 404 || $page.status === 429 ? $page.error?.message : 'Something broke on our side. Your cart is kept. Try again in a minute.'}</p>
	<div><a class="button main" href="/">Back to the shop</a></div>
</div>
