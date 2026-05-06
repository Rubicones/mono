<script lang="ts">
	import { browser } from '$app/environment';
	import AsciiParamRow from '$lib/AsciiParamRow.svelte';
	import { lfoDepth, lfoRateHz, lfoTarget } from '$lib/audioEngine.js';

	type TargetOpt = 'none' | 'volume' | 'detune' | 'filter';

	const TARGET_ROWS: [TargetOpt, string][] = [
		['none', 'NONE'],
		['volume', 'VOL'],
		['detune', 'DTN'],
		['filter', 'FLT']
	];

	const vw = 160;
	const vh = 80;
	const samples = 96;

	let drag = $state(false);
	let anim = $state(0);

	function clamp(v: number, min: number, max: number) {
		return Math.max(min, Math.min(max, v));
	}

	function xToRate(nx: number) {
		const lo = Math.log(0.1);
		const hi = Math.log(20);
		return Math.exp(lo + clamp(nx, 0, 1) * (hi - lo));
	}

	function yToDepth(ny: number) {
		return clamp(1 - ny, 0, 1);
	}

	function applyPointer(clientX: number, clientY: number, rect: DOMRectReadOnly) {
		const nx = clamp((clientX - rect.left) / rect.width, 0, 1);
		const ny = clamp((clientY - rect.top) / rect.height, 0, 1);
		lfoRateHz.set(xToRate(nx));
		lfoDepth.set(yToDepth(ny));
	}

	function onSurfDown(e: PointerEvent & { currentTarget: SVGSVGElement }) {
		e.currentTarget.setPointerCapture(e.pointerId);
		drag = true;
		const r = e.currentTarget.getBoundingClientRect();
		applyPointer(e.clientX, e.clientY, r);
	}

	function onSurfMove(e: PointerEvent & { currentTarget: SVGSVGElement }) {
		if (!drag) return;
		const r = e.currentTarget.getBoundingClientRect();
		applyPointer(e.clientX, e.clientY, r);
	}

	function onSurfUp(e: PointerEvent & { currentTarget: SVGSVGElement }) {
		drag = false;
		try {
			e.currentTarget.releasePointerCapture(e.pointerId);
		} catch {
			//
		}
	}

	function onSurfLeave() {
		drag = false;
	}

	function parseRateHz(s: string): number | null {
		const n = parseFloat(s.replace(/hz/gi, '').replace(/,/g, '.').trim());
		return Number.isFinite(n) ? n : null;
	}

	function parseDepth01(s: string): number | null {
		const t = s.trim();
		const pct = t.includes('%');
		const n = parseFloat(t.replace(/%/g, '').replace(/,/g, '.'));
		if (!Number.isFinite(n)) return null;
		if (pct) return n / 100;
		if (n > 1) return n / 100;
		return n;
	}

	let wavePts = $derived.by(() => {
		void anim;
		const hz = clamp($lfoRateHz, 0.1, 20);
		const depth = clamp($lfoDepth, 0, 1);
		const tgt = $lfoTarget as TargetOpt;
		const t = browser ? anim * hz * Math.PI * 2 : 0;
		let pts: string[] = [];
		if (tgt === 'none' || depth < 1e-5) {
			const y = vh / 2;
			return `0,${y} ${vw},${y}`;
		}
		const amp = depth * (vh / 2 - 6);
		for (let i = 0; i < samples; i += 1) {
			const px = (i / (samples - 1)) * vw;
			const ph = (i / (samples - 1)) * Math.PI * 4 + t;
			const py = vh / 2 - Math.sin(ph) * amp;
			pts.push(`${px},${clamp(py, 2, vh - 2)}`);
		}
		return pts.join(' ');
	});

	$effect(() => {
		if (!browser) return;
		let id = 0;
		const t0 = performance.now();
		const loop = (now: number) => {
			id = requestAnimationFrame(loop);
			anim = (now - t0) / 1000;
		};
		id = requestAnimationFrame(loop);
		return () => cancelAnimationFrame(id);
	});
</script>

<div class="lfo">
	<div class="ascii-head">
		<span class="ascii-head-wide">┌ LFO MOD ─────────────────────────────────┐</span>
		<span class="ascii-head-compact">┌ LFO MOD ──────────────────┐</span>
	</div>

	<div class="target-bar" role="toolbar" aria-label="LFO modulation target">
		<span class="lab">Target</span>
		{#each TARGET_ROWS as row (row[0])}
			<button type="button" class="tgt" class:on={$lfoTarget === row[0]} onclick={() => lfoTarget.set(row[0])}
				>{row[1]}</button
			>
		{/each}
	</div>

	<div class="viz-wrap">
		<svg
			class="surf"
			viewBox={`0 0 ${vw} ${vh}`}
			width={vw}
			height={vh}
			shape-rendering="crispEdges"
			role="application"
			aria-label="LFO shape — drag horizontally for rate, vertically for depth"
			onpointerdown={onSurfDown}
			onpointermove={onSurfMove}
			onpointerup={onSurfUp}
			onpointerleave={onSurfLeave}
		>
			<rect width={vw} height={vh} fill="#ffffff" stroke="#000000" stroke-width="1" />
			{#each Array.from({ length: 17 }, (_v, gx) => gx) as gx (gx)}
				<line
					x1={(gx / 16) * vw}
					y1="0"
					x2={(gx / 16) * vw}
					y2={vh}
					stroke="rgba(0,0,0,0.1)"
					stroke-width="1"
				/>
			{/each}
			{#each Array.from({ length: 9 }, (_v, gy) => gy) as gy (gy)}
				<line
					x1="0"
					y1={(gy / 8) * vh}
					x2={vw}
					y2={(gy / 8) * vh}
					stroke="rgba(0,0,0,0.1)"
					stroke-width="1"
				/>
			{/each}
			<line x1="0" y1={vh / 2} x2={vw} y2={vh / 2} stroke="#000000" stroke-width="1" />
			<polyline
				points={wavePts}
				fill="none"
				stroke="#000000"
				stroke-width="1"
				vector-effect="non-scaling-stroke"
			/>
		</svg>
		<pre class="viz-hint mono">DRAG → RATE · ↑ DEPTH</pre>
	</div>

	<AsciiParamRow
		label="RATE"
		value={$lfoRateHz}
		min={0.1}
		max={20}
		format={(v) => `${v.toFixed(2)} Hz`}
		parse={parseRateHz}
		onCommit={(v) => lfoRateHz.set(v)}
	/>
	<AsciiParamRow
		label="DEPTH"
		value={$lfoDepth}
		min={0}
		max={1}
		format={(v) => `${Math.round(v * 100)}%`}
		parse={parseDepth01}
		onCommit={(v) => lfoDepth.set(v)}
	/>
</div>

<style>
	.lfo {
		display: grid;
		gap: 0.35rem;
		border: 1px solid var(--ink);
		padding: 0.45rem;
		background: var(--surf);
		color: var(--ink);
		font-family: 'JetBrains Mono', 'Courier New', monospace;
		font-size: 0.75rem;
		--fg-slot: var(--ink);
		--surface-slot: var(--surf);
	}
	.ascii-head {
		margin: 0 0 0.05rem;
		font: inherit;
		line-height: 1;
	}
	.ascii-head-wide {
		display: block;
		white-space: nowrap;
	}
	.ascii-head-compact {
		display: none;
		white-space: nowrap;
		font-size: clamp(10px, 2.85vw, 0.75rem);
	}
	@media (max-width: 920px), (max-height: 520px) and (orientation: landscape) {
		.ascii-head-wide {
			display: none;
		}
		.ascii-head-compact {
			display: block;
		}
	}
	.target-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem;
	}
	.lab {
		font: inherit;
		text-transform: uppercase;
		margin-right: 0.25rem;
	}
	.tgt {
		border: 1px solid var(--ink);
		background: var(--surf);
		color: var(--ink);
		font: inherit;
		padding: 0.12rem 0.35rem;
		cursor: pointer;
		min-width: 2.4rem;
	}
	.tgt.on {
		background: var(--ink);
		color: var(--surf);
	}
	.viz-wrap {
		display: grid;
		gap: 0.15rem;
	}
	.surf {
		display: block;
		touch-action: none;
		cursor: crosshair;
	}
	.viz-hint {
		margin: 0;
		font-size: 0.62rem;
		opacity: 0.75;
		line-height: 1;
	}
	.mono {
		font-variant-numeric: tabular-nums;
	}
</style>
