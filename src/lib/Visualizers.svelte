git init<script lang="ts">
	let {
		waveformData,
		spectrumData
	}: {
		waveformData: Float32Array;
		spectrumData: Float32Array;
	} = $props();

	const plotBg = 'var(--surf)';
	const plotStroke = 'var(--ink)';

	function clamp(v: number, min: number, max: number) {
		return Math.max(min, Math.min(max, v));
	}

	function waveformPath() {
		if (!waveformData?.length) return '';
		const step = Math.max(1, Math.floor(waveformData.length / 140));
		const pts: string[] = [];
		let pi = 0;
		for (let i = 0; i < waveformData.length && pi <= 140; i += step) {
			const x = (pi / 140) * 640;
			const y = 60 - waveformData[i] * 50;
			pts.push(`${x},${y}`);
			pi += 1;
		}
		return pts.join(' ');
	}

	function spectrumBars() {
		if (!spectrumData?.length) return Array.from({ length: 64 }, () => 0);
		const bins = 64;
		const step = Math.max(1, Math.floor(spectrumData.length / bins));
		return Array.from({ length: bins }, (_, i) => {
			const db = spectrumData[i * step] ?? -120;
			return clamp((db + 120) / 120, 0, 1);
		});
	}

</script>

<div class="viz">
	<div class="block">
		<div class="title title-scope">
			<span class="title-wide">┌ MASTER OSCILLOSCOPE ───────────────────────────┐</span>
			<span class="title-narrow">┌ OSC / WAVE ────────────┐</span>
		</div>
		<div class="plot-slot scope-slot">
			<svg class="scope" viewBox="0 0 640 120" preserveAspectRatio="none" shape-rendering="crispEdges">
				<rect x="0" y="0" width="640" height="120" fill={plotBg} />
				<polyline
					points={waveformPath()}
					fill="none"
					stroke={plotStroke}
					stroke-width="1"
					vector-effect="non-scaling-stroke"
				/>
			</svg>
		</div>
		<div class="title title-spec">
			<span class="title-wide">┌ SPECTRUM ANALYSER ─────────────────────────────┐</span>
			<span class="title-narrow">┌ SPECTRUM / FFT ────────┐</span>
		</div>
		<div class="plot-slot spec-slot">
			<svg class="spec" viewBox="0 0 640 120" preserveAspectRatio="none" shape-rendering="crispEdges">
				<rect x="0" y="0" width="640" height="120" fill={plotBg} />
				{#each spectrumBars() as b, i (i)}
					<line
						x1={8 + i * 10}
						y1="118"
						x2={8 + i * 10}
						y2={118 - b * 108}
						stroke={plotStroke}
						stroke-width="1"
					/>
				{/each}
			</svg>
		</div>
	</div>
</div>

<style>
	.viz {
		display: grid;
		gap: 0.45rem;
		min-width: 0;
		max-width: 100%;
		box-sizing: border-box;
	}
	.block {
		display: grid;
		gap: 0.28rem;
		min-width: 0;
		max-width: 100%;
	}
	.title {
		font-family: 'JetBrains Mono', 'Courier New', monospace;
		max-width: 100%;
		min-width: 0;
		overflow: hidden;
		font-size: clamp(0.52rem, 2.85vw, 0.82rem);
		line-height: 1.15;
		white-space: normal;
	}
	.title-wide {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
		white-space: nowrap;
	}
	.title-narrow {
		display: none;
		overflow: hidden;
		text-overflow: ellipsis;
		max-width: 100%;
		white-space: nowrap;
		font-size: 0.95em;
		line-height: 1;
	}
	/* Align with mobile keyboard / tools layout (`Keyboard.svelte` MOBILE_KB_MQ) */
	@media (max-width: 920px), (max-height: 520px) and (orientation: landscape) {
		.title-wide {
			display: none;
		}
		.title-narrow {
			display: block;
		}
	}
	.plot-slot {
		width: 100%;
		max-width: 100%;
		min-width: 0;
		aspect-ratio: 640 / 120;
		min-height: clamp(52px, 18vw, 120px);
		box-sizing: border-box;
		overflow: hidden;
		border: 1px solid var(--ink, currentColor);
	}
	.scope,
	.spec {
		display: block;
		width: 100%;
		max-width: 100%;
		height: 100%;
		min-width: 0;
	}
</style>
