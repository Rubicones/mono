<script>
	import { browser } from '$app/environment';
	import App from '$lib/App.svelte';
	import MobilePlaceholder from '$lib/MobilePlaceholder.svelte';

	const MOBILE_MQ = '(max-width: 920px), (max-height: 520px) and (orientation: landscape)';

	let isMobile = $state(browser ? window.matchMedia(MOBILE_MQ).matches : false);

	$effect(() => {
		if (!browser) return;
		const mq = window.matchMedia(MOBILE_MQ);
		const sync = () => {
			isMobile = mq.matches;
		};
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});
</script>

<!-- CSS gate: visible on mobile before hydration -->
<div class="mobile-only">
	<MobilePlaceholder />
</div>

{#if !isMobile}
	<App />
{/if}

<style>
	.mobile-only {
		display: none;
	}

	@media (max-width: 920px), (max-height: 520px) and (orientation: landscape) {
		.mobile-only {
			display: block;
		}

		:global(html),
		:global(body) {
			overflow: auto;
			height: auto;
			max-height: none;
		}
	}
</style>
