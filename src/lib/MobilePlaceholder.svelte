<script lang="ts">
	import asciiRaw from './mobile_placeholder.txt?raw';

	const ART = String(asciiRaw).replace(/\r\n/g, '\n').replace(/\n+$/, '');
</script>

<main class="gate" aria-label="Desktop only">
	<pre class="art mono" aria-hidden="false">{ART}</pre>
	<p class="sr-only">
		Monochround works on desktop only for now. Please open this app on a laptop or desktop computer.
	</p>
</main>

<style>
	.gate {
		--surf: #fff;
		--ink: #000;
		color: var(--ink);
		background: var(--surf);
		min-height: 100vh;
		min-height: 100dvh;
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: center;
		padding: max(1rem, env(safe-area-inset-top)) max(0.75rem, env(safe-area-inset-right))
			max(1rem, env(safe-area-inset-bottom)) max(0.75rem, env(safe-area-inset-left));
		overflow: auto;
		-webkit-overflow-scrolling: touch;
	}

	.art {
		margin: 0;
		font-family: 'JetBrains Mono', 'Courier New', monospace;
		font-size: clamp(0.48rem, 2.65vw, 0.72rem);
		line-height: 1.15;
		white-space: pre;
		max-width: 100%;
		overflow-x: auto;
		user-select: none;
	}

	.mono {
		font-variant-numeric: tabular-nums;
	}

	.sr-only {
		position: absolute;
		width: 1px;
		height: 1px;
		padding: 0;
		margin: -1px;
		overflow: hidden;
		clip: rect(0, 0, 0, 0);
		white-space: nowrap;
		border: 0;
	}
</style>
