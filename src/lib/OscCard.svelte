<script lang="ts">
	import AsciiParamRow from '$lib/AsciiParamRow.svelte';

	let {
		osc,
		onTypeChange,
		onGainSet,
		onDetuneSet,
		onEnvelopeSet,
		displayWave,
		onWaveChange,
		onSmooth,
		onRemove,
		invert = false
	}: {
		osc: {
			id: number;
			type: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'custom';
			gain: number;
			detune: number;
			wave: number[];
			attack: number;
			decay: number;
			sustain: number;
			release: number;
		};
		onTypeChange: (next: 'sine' | 'square' | 'sawtooth' | 'triangle' | 'custom') => void;
		onGainSet: (v: number) => void;
		onDetuneSet: (v: number) => void;
		onEnvelopeSet: (
			which: 'attack' | 'decay' | 'sustain' | 'release',
			v: number
		) => void;
		displayWave: number[];
		onWaveChange: (next: number[]) => void;
		onSmooth: () => void;
		onRemove: () => void;
		invert?: boolean;
	} = $props();
	const TYPES = ['sine', 'square', 'sawtooth', 'triangle', 'custom'];
	const viewW = 220;
	const viewH = 140;
	let drawing = false;
	let lastIdx = -1;
	let lastValue = 0;

	const gridStroke = $derived(invert ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.1)');

	function sparkPath() {
		return displayWave
			.map((v: number, i: number) => {
				const x = (i / (displayWave.length - 1)) * viewW;
				const y = ((1 - (v + 1) / 2) * (viewH - 12)) + 6;
				return `${x},${y}`;
			})
			.join(' ');
	}

	function clamp(v: number, min: number, max: number) {
		return Math.max(min, Math.min(max, v));
	}

	const adsrW = 176;
	const adsrH = 76;
	const adsrPad = 5;

	/** Time-proportional ADSR polyline; updates with A/D/S/R (x = time, y = level). */
	let adsrPoly = $derived.by(() => {
		const A = osc.attack;
		const D = osc.decay;
		const S = clamp(osc.sustain, 0, 1);
		const R = osc.release;
		const hold = Math.max(0.05, 0.22 * (A + D + R));
		const T = Math.max(1e-6, A + D + R + hold);
		const iw = adsrW - 2 * adsrPad;
		const ih = adsrH - 2 * adsrPad;
		const yBase = adsrPad + ih;
		const yPeak = adsrPad;
		const ySus = yPeak + (yBase - yPeak) * (1 - S);

		const x0 = adsrPad;
		const xA = adsrPad + (A / T) * iw;
		const xD = adsrPad + ((A + D) / T) * iw;
		const xHold = adsrPad + ((A + D + hold) / T) * iw;
		const xEnd = adsrPad + iw;

		return `${x0},${yBase} ${xA},${yPeak} ${xD},${ySus} ${xHold},${ySus} ${xEnd},${yBase}`;
	});

	function writePoint(clientX: number, clientY: number, host: SVGSVGElement) {
		if (osc.type !== 'custom') return;
		const rect = host.getBoundingClientRect();
		const x = clamp(clientX - rect.left, 0, rect.width);
		const y = clamp(clientY - rect.top, 0, rect.height);
		const idx = clamp(Math.round((x / rect.width) * (osc.wave.length - 1)), 0, osc.wave.length - 1);
		const value = clamp((1 - y / rect.height) * 2 - 1, -1, 1);
		const next = [...osc.wave];
		if (lastIdx < 0 || lastIdx === idx) {
			next[idx] = value;
		} else {
			const start = Math.min(lastIdx, idx);
			const end = Math.max(lastIdx, idx);
			for (let i = start; i <= end; i += 1) {
				const t = (i - start) / Math.max(1, end - start);
				const v =
					idx > lastIdx
						? lastValue + (value - lastValue) * t
						: value + (lastValue - value) * t;
				next[i] = clamp(v, -1, 1);
			}
		}
		onWaveChange(next);
		lastIdx = idx;
		lastValue = value;
	}

	function onDown(e: PointerEvent) {
		if (osc.type !== 'custom') return;
		drawing = true;
		writePoint(e.clientX, e.clientY, e.currentTarget as SVGSVGElement);
	}

	function onMove(e: PointerEvent) {
		if (!drawing) return;
		writePoint(e.clientX, e.clientY, e.currentTarget as SVGSVGElement);
	}

	function onUp() {
		drawing = false;
		lastIdx = -1;
	}

	const fg = $derived(invert ? '#fff' : '#000');
	const adsrBg = $derived(invert ? '#000000' : '#ffffff');
	const adsrFg = $derived(invert ? '#ffffff' : '#000000');

	function parseGainPct(s: string): number | null {
		const raw = s.trim().replace(/%/g, '').replace(/,/g, '.').trim();
		const n = parseFloat(raw);
		if (!Number.isFinite(n)) return null;
		if (s.includes('%')) return n / 100;
		if (Math.abs(n) <= 1) return n;
		return n / 100;
	}

	function parseDetuneCents(s: string): number | null {
		const n = parseFloat(s.replace(/,/g, '.').trim());
		return Number.isFinite(n) ? n : null;
	}

	function parseSeconds(s: string): number | null {
		const n = parseFloat(s.replace(/s$/i, '').replace(/,/g, '.').trim());
		return Number.isFinite(n) ? n : null;
	}

	function parseSustainFrac(s: string): number | null {
		const t = s.trim();
		const pct = t.includes('%');
		const n = parseFloat(t.replace(/%/g, '').replace(/,/g, '.'));
		if (!Number.isFinite(n)) return null;
		if (pct) return n / 100;
		if (n > 1) return n / 100;
		return n;
	}

	function fmtDetune(v: number) {
		const abs = Math.abs(v).toFixed(1);
		return v >= 0 ? `+${abs}` : `-${abs}`;
	}
</script>

<svelte:window onpointerup={onUp} />

<div class="card" class:invert-theme={invert}>
	<div class="wave-wrap">
		<svg
			viewBox={`0 0 ${viewW} ${viewH}`}
			class="slot-view"
			shape-rendering="crispEdges"
			role="application"
			aria-label={`Oscillator ${osc.id} waveform`}
			onpointerdown={onDown}
			onpointermove={onMove}
		>
			<rect x="0" y="0" width={viewW} height={viewH} fill="transparent" stroke={fg} />
			{#each Array.from({ length: 9 }, (_v, i) => i) as gy (gy)}
				<line
					x1="0"
					y1={(gy / 8) * viewH}
					x2={viewW}
					y2={(gy / 8) * viewH}
					stroke={gridStroke}
					stroke-width="1"
				/>
			{/each}
			{#each Array.from({ length: 17 }, (_v, i) => i) as gx (gx)}
				<line
					x1={(gx / 16) * viewW}
					y1="0"
					x2={(gx / 16) * viewW}
					y2={viewH}
					stroke={gridStroke}
					stroke-width="1"
				/>
			{/each}
			<line x1="0" y1={viewH / 2} x2={viewW} y2={viewH / 2} stroke={fg} stroke-width="1" />
			<polyline points={sparkPath()} fill="none" stroke={fg} stroke-width="1.5" vector-effect="non-scaling-stroke" />
		</svg>
	</div>
	<div class="controls">
		<div class="top-row">
			<select
				class="select"
				value={osc.type}
				onchange={(e) =>
					onTypeChange((e.currentTarget as HTMLSelectElement).value as 'sine' | 'square' | 'sawtooth' | 'triangle' | 'custom')}
			>
				{#each TYPES as t}
					<option value={t}>{t}</option>
				{/each}
			</select>
			<div class="extras">
				{#if osc.type === 'custom'}
					<button class="btn slim" onclick={onSmooth}>[ SMOOTH ]</button>
					<span>[ DRAW ]</span>
				{/if}
			</div>
			<button class="btn" onclick={onRemove}>[ X ]</button>
		</div>
		<AsciiParamRow
			label="VOL"
			value={osc.gain}
			min={0}
			max={1}
			format={(v) => `${Math.round(v * 100)}%`}
			parse={parseGainPct}
			onCommit={onGainSet}
		/>
		<AsciiParamRow
			label="DTN"
			value={osc.detune}
			min={-1200}
			max={1200}
			format={fmtDetune}
			parse={parseDetuneCents}
			onCommit={onDetuneSet}
		/>
		<div class="env-block">
			<div class="env-sliders">
				<AsciiParamRow
					label="A"
					labelClass="ens"
					value={osc.attack}
					min={0.005}
					max={2}
					format={(v) => `${v.toFixed(3)}s`}
					parse={parseSeconds}
					onCommit={(v) => onEnvelopeSet('attack', v)}
				/>
				<AsciiParamRow
					label="D"
					labelClass="ens"
					value={osc.decay}
					min={0.1}
					max={2}
					format={(v) => `${v.toFixed(3)}s`}
					parse={parseSeconds}
					onCommit={(v) => onEnvelopeSet('decay', v)}
				/>
				<AsciiParamRow
					label="S"
					labelClass="ens"
					value={osc.sustain}
					min={0}
					max={1}
					format={(v) => `${Math.round(v * 100)}%`}
					parse={parseSustainFrac}
					onCommit={(v) => onEnvelopeSet('sustain', v)}
				/>
				<AsciiParamRow
					label="R"
					labelClass="ens"
					value={osc.release}
					min={0.1}
					max={5}
					format={(v) => `${v.toFixed(3)}s`}
					parse={parseSeconds}
					onCommit={(v) => onEnvelopeSet('release', v)}
				/>
			</div>
			<div class="adsr-viz">
				<svg
					class="adsr-chart"
					viewBox={`0 0 ${adsrW} ${adsrH}`}
					width={adsrW}
					height={adsrH}
					preserveAspectRatio="none"
					shape-rendering="crispEdges"
					role="img"
					aria-label={`ADSR envelope: attack ${osc.attack}s, decay ${osc.decay}s, sustain ${osc.sustain}, release ${osc.release}s`}
				>
					<rect x="0" y="0" width={adsrW} height={adsrH} fill={adsrBg} stroke={adsrFg} stroke-width="1" />
					<polyline
						points={adsrPoly}
						fill="none"
						stroke={adsrFg}
						stroke-width="1"
						vector-effect="non-scaling-stroke"
					/>
				</svg>
				<div class="adsr-caption">ENV</div>
			</div>
		</div>
	</div>
</div>

<style>
	.card {
		border: 1px solid var(--fg-slot, #000);
		padding: 0.35rem;
		display: grid;
		gap: 0.45rem;
		grid-template-columns: 230px 1fr;
		min-height: 160px;
		background: var(--surface-slot, #fff);
		color: var(--fg-slot, #000);
		--surface-slot: #fff;
		--fg-slot: #000;
		font-family: 'JetBrains Mono', 'Courier New', monospace;
	}
	.card.invert-theme {
		--surface-slot: #000;
		--fg-slot: #fff;
	}
	.wave-wrap {
		position: relative;
	}
	.slot-view {
		width: 100%;
		height: auto;
		cursor: crosshair;
		display: block;
	}
	.env-block {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		gap: 0.5rem;
		align-items: center;
	}
	.env-sliders {
		display: grid;
		gap: 0.3rem;
		min-width: 0;
	}
	.adsr-viz {
		display: grid;
		justify-items: end;
		gap: 0.12rem;
		flex-shrink: 0;
	}
	.adsr-chart {
		display: block;
		width: 176px;
		height: auto;
		max-width: 100%;
	}
	.adsr-caption {
		font-size: 0.62rem;
		line-height: 1;
		opacity: 0.72;
		width: 176px;
		text-align: right;
		font-variant-numeric: tabular-nums;
	}
	.controls {
		display: grid;
		gap: 0.3rem;
		align-content: start;
		font-size: 0.72rem;
		width: 100%;
	}
	.top-row {
		display: grid;
		grid-template-columns: 11rem 1fr auto;
		gap: 0.35rem;
		align-items: center;
	}
	.extras {
		display: flex;
		gap: 0.35rem;
		align-items: center;
		flex-wrap: wrap;
	}
	:global(.env-sliders .param-row .lab.ens) {
		font-size: 0.68rem;
	}
	.btn {
		border: 1px solid var(--fg-slot, #000);
		background: var(--surface-slot, #fff);
		color: var(--fg-slot, #000);
		font: inherit;
		padding: 0.08rem 0.2rem;
	}
	.btn.slim {
		padding: 0.06rem 0.35rem;
		font-size: 0.68rem;
	}
	.select {
		border: 1px solid var(--fg-slot, #000);
		background: var(--surface-slot, #fff);
		color: inherit;
		font: inherit;
		padding: 0.06rem 0.15rem;
	}
	.btn:active {
		background: var(--fg-slot, #000);
		color: var(--surface-slot, #fff);
	}

	@media (max-width: 768px) {
		.card {
			grid-template-columns: 1fr;
			min-height: 0;
		}
		.env-block {
			grid-template-columns: 1fr;
		}
		.adsr-viz {
			justify-items: start;
			width: 100%;
		}
		.adsr-chart {
			width: min(176px, 100%);
			margin-inline: auto;
		}
		.adsr-caption {
			width: 100%;
			text-align: center;
		}
		.top-row {
			grid-template-columns: 1fr;
		}
	}
</style>
