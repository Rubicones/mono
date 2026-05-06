<script lang="ts">
	import { onDestroy } from 'svelte';
	import { get } from 'svelte/store';
	import Keyboard from '$lib/Keyboard.svelte';
	import Visualizers from '$lib/Visualizers.svelte';
	import OscCard from '$lib/OscCard.svelte';
	import AsciiParamRow from '$lib/AsciiParamRow.svelte';
	import FxRack from '$lib/FxRack.svelte';
	import LfoModule from '$lib/LfoModule.svelte';
	import {
		activeNotes,
		addOscillator,
		audioReady,
		baseOctave,
		engine,
		octaveShift,
		oscillators,
		patchOscillator,
		removeOscillator,
		sessionRecorderSupported,
		setOscWave
	} from '$lib/audioEngine';

	const METADATA = '| SAMPLERATE: 44.1k | BUFFER: 128 | LATENCY: 2ms | TEMP: 22C |';
	const REC_ASCII_FRAMES = ['[>▒░░░░░░<]', '[>░▒░░░░░<]'];
	let flashing = $state(true);
	let raf: number | null = null;
	let waveformData = $state<Float32Array>(new Float32Array(0));
	let spectrumData = $state<Float32Array>(new Float32Array(0));
	let masterVol = $state(0.8);
	let isMuted = $state(false);
	let peakLevel = $state(0);
	let peakClip = $state(false);
	let themeInv = $state(false);

	type RecStatus = 'IDLE' | 'RECORDING' | 'ENCODING';
	let recStatus = $state<RecStatus>('IDLE');
	let recAnimTick = $state(0);
	let recSec = $state(0);
	let recordStartMs = $state(0);
	let asciiAnimTimer: ReturnType<typeof setInterval> | null = null;
	let recClockTimer: ReturnType<typeof setInterval> | null = null;

	let targetOct = $derived($baseOctave + $octaveShift);
	let recAsciiLine = $derived(
		recStatus === 'RECORDING' ? REC_ASCII_FRAMES[recAnimTick % 2] : ''
	);

	function clamp(v: number, min: number, max: number) {
		return Math.max(min, Math.min(max, v));
	}

	function primitiveWave(type: string) {
		return Array.from({ length: 32 }, (_, i) => {
			const t = i / 31;
			if (type === 'square') return t < 0.5 ? 1 : -1;
			if (type === 'sawtooth') return t * 2 - 1;
			if (type === 'triangle') return 1 - 4 * Math.abs(t - 0.5);
			return Math.sin(t * Math.PI * 2);
		});
	}

	function smoothWave(points: number[]) {
		return points.map((_, i) => {
			const a = points[i - 1] ?? points[i];
			const b = points[i];
			const c = points[i + 1] ?? points[i];
			return clamp((a + b + c) / 3, -1, 1);
		});
	}

	function envClamp(
		which: 'attack' | 'decay' | 'sustain' | 'release',
		v: number
	): number {
		if (which === 'attack') return clamp(v, 0.005, 2);
		if (which === 'decay') return clamp(v, 0.1, 2);
		if (which === 'sustain') return clamp(v, 0, 1);
		return clamp(v, 0.1, 5);
	}

	async function startAudio() {
		await engine.start();
		flashing = false;
	}

	function clearRecordingIntervals() {
		if (asciiAnimTimer) clearInterval(asciiAnimTimer);
		if (recClockTimer) clearInterval(recClockTimer);
		asciiAnimTimer = null;
		recClockTimer = null;
	}

	function mmss(totalSec: number) {
		const m = Math.floor(totalSec / 60);
		const s = totalSec % 60;
		return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
	}

	function downloadSessionBlob(blob: Blob) {
		if (!blob.size) return;
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		const ts = new Date().toISOString().replace(/[:.]/g, '-');
		let ext = 'webm';
		if (blob.type.includes('wav')) ext = 'wav';
		else if (blob.type.includes('ogg')) ext = 'ogg';
		a.href = url;
		a.download = `wave-lab-session-${ts}.${ext}`;
		a.rel = 'noopener';
		a.click();
		setTimeout(() => URL.revokeObjectURL(url), 2500);
	}

	async function toggleSessionRecording() {
		if (!sessionRecorderSupported) return;
		if (recStatus === 'ENCODING') return;

		if (recStatus === 'RECORDING') {
			recStatus = 'ENCODING';
			clearRecordingIntervals();
			try {
				const blob = await engine.stopRecording();
				recStatus = 'IDLE';
				recSec = 0;
				if (blob) downloadSessionBlob(blob);
			} catch {
				recStatus = 'IDLE';
				recSec = 0;
			}
			return;
		}

		try {
			await startAudio();
			if (!engine.canRecord()) return;
			await engine.startRecording();
			recStatus = 'RECORDING';
			recordStartMs = performance.now();
			recSec = 0;
			recAnimTick = 0;
			asciiAnimTimer = setInterval(() => {
				recAnimTick += 1;
			}, 450);
			recClockTimer = setInterval(() => {
				recSec = Math.floor((performance.now() - recordStartMs) / 1000);
			}, 250);
		} catch {
			recStatus = 'IDLE';
			clearRecordingIntervals();
		}
	}

	async function onNoteOn(note: string) {
		if (!get(audioReady)) await startAudio();
		await engine.attack(note);
		activeNotes.update((l) => (l.includes(note) ? l : [...l, note]));
	}

	function onNoteOff(note: string) {
		engine.release(note);
		activeNotes.update((l) => l.filter((n) => n !== note));
	}

	function onKeyboardNoteOn(note: string) {
		return onNoteOn(note);
	}

	function onKeyboardNoteOff(note: string) {
		onNoteOff(note);
	}

	function tick() {
		if (!get(audioReady) || isMuted) {
			waveformData = new Float32Array(0);
			spectrumData = new Float32Array(0);
			peakLevel = 0;
			peakClip = false;
			raf = requestAnimationFrame(tick);
			return;
		}
		waveformData = engine.getWave();
		spectrumData = engine.getFFT();
		let m = 0;
		for (let i = 0; i < waveformData.length; i += 1) {
			m = Math.max(m, Math.abs(waveformData[i]));
		}
		peakLevel = m;
		peakClip = m > 0.95;
		raf = requestAnimationFrame(tick);
	}

	$effect(() => {
		engine.setMaster(masterVol);
	});

	$effect(() => {
		engine.applyMute(isMuted);
	});

	$effect(() => {
		raf = requestAnimationFrame(tick);
		return () => raf && cancelAnimationFrame(raf);
	});

	onDestroy(() => {
		clearRecordingIntervals();
		engine.dispose();
	});
</script>

<svelte:head>
	<meta name="theme-color" content="#ffffff" />
</svelte:head>

<main class="lab" class:theme-inv={themeInv}>
	<header class="lab-viewport-header lab-panel in" aria-label="Lab transport">
		<div class="lab-header-grid">
			<div class="lab-header-meta mono">{METADATA}</div>
			<div class="lab-header-rec">
				{#if recStatus === 'RECORDING' && recAsciiLine}
					<span class="rec-ascii mono" aria-hidden="true">{recAsciiLine}</span>
				{/if}
				<span class="mono rec-time">REC TIME: {mmss(recSec)}</span>
				<button
					type="button"
					class="btn btn-rec"
					class:rec-stop={recStatus === 'RECORDING'}
					disabled={!sessionRecorderSupported || recStatus === 'ENCODING'}
					onclick={() => void toggleSessionRecording()}
				>
					{recStatus === 'RECORDING' ? '[ STOP ]' : '[ REC ]'}
				</button>
			</div>
			<div class="mono lab-header-status">STATUS: {recStatus}</div>
		</div>
	</header>

	<div class="lab-shell">
		<div class="lab-top">
			<section class="rack-pane lab-panel in">
				<div class="title rack-title-wide">┌ OSC RACK ──────────────────────────────┐</div>
				<div class="title rack-title-compact">┌ OSC RACK ──────────────────┐</div>
				<div class="stack rack-stack">
					{#each $oscillators as osc (osc.id)}
						<OscCard
							invert={themeInv}
							osc={{
								id: osc.id,
								type: osc.type,
								gain: osc.gain,
								detune: osc.detune,
								wave: osc.wave,
								attack: osc.attack ?? 0.02,
								decay: osc.decay ?? 0.2,
								sustain: osc.sustain ?? 0.7,
								release: osc.release ?? 0.25
							}}
							displayWave={osc.type === 'custom' ? osc.wave : primitiveWave(osc.type)}
							onTypeChange={(next) =>
								patchOscillator(
									osc.id,
									next === 'custom'
										? {
												type: 'custom',
												wave: Array.from({ length: 32 }, (_, i) => Math.sin((i / 32) * Math.PI * 2))
											}
										: { type: next as 'sine' | 'square' | 'sawtooth' | 'triangle' }
								)}
							onGainSet={(v) => patchOscillator(osc.id, { gain: clamp(v, 0, 1) })}
							onDetuneSet={(v) => patchOscillator(osc.id, { detune: clamp(v, -1200, 1200) })}
							onEnvelopeSet={(which, v) =>
								patchOscillator(osc.id, { [which]: envClamp(which, v) })}
							onWaveChange={(next) =>
								setOscWave(osc.id, next.map((v) => clamp(v, -1, 1)))}
							onSmooth={() => setOscWave(osc.id, smoothWave(osc.wave))}
							onRemove={() => removeOscillator(osc.id)}
						/>
					{/each}
					<button class="btn" onclick={addOscillator}>[ + ADD OSC ]</button>
				</div>
			</section>
			<aside class="tools-pane lab-panel in">
				<div class="views tools-views">
					<Visualizers {waveformData} {spectrumData} />
				</div>
				<LfoModule />
				<FxRack invert={themeInv} />
				<div class="title tools-global-head">┌ GLOBAL ────────────────┐</div>
				<div>OCTAVE: {targetOct}</div>
				<div class="row">
					<button class="btn" onclick={() => octaveShift.update((v) => Math.max(-2, v - 1))}>[ -1 ]</button>
					<button class="btn" onclick={() => octaveShift.update((v) => Math.min(3, v + 1))}>[ +1 ]</button>
					<button class="btn slim" onclick={() => (themeInv = !themeInv)}>[ INV ]</button>
				</div>
				<button class="btn" class:flash={flashing} onclick={startAudio}>
					{$audioReady ? 'AUDIO READY' : 'START AUDIO'}
				</button>
				<div class="meter-row mono">
					<div class="master-param">
						<AsciiParamRow
							label="MST"
							value={masterVol}
							min={0}
							max={1}
							format={(v) => `${Math.round(v * 100)}%`}
							parse={(s) => {
								const raw = s.trim().replace(/%/g, '').replace(/,/g, '.').trim();
								const n = parseFloat(raw);
								if (!Number.isFinite(n)) return null;
								if (s.includes('%')) return n / 100;
								if (Math.abs(n) <= 1) return n;
								return n / 100;
							}}
							onCommit={(v) => (masterVol = clamp(v, 0, 1))}
						/>
					</div>
					<div class="peak-wrap" aria-hidden="true">
						<div
							class="peak-bar"
							class:clip={peakClip}
							style={`height:${Math.round(peakLevel * 100)}%;`}
						></div>
						<span class="peak-cap"></span>
					</div>
				</div>
				<div class="row">
					<button class="btn" class:muted={isMuted} onclick={() => (isMuted = !isMuted)}>{isMuted ? 'UNMUTE' : 'MUTE'}</button>
				</div>
			</aside>
		</div>
		<footer class="keyboard-pane lab-panel in" class:theme-inv-key={themeInv}>
			<div class="keyboard-scroll">
				<div class="title kb-title kb-title-wide">┌ KEYBOARD ──────────────────────────────┐</div>
				<div class="title kb-title kb-title-compact">┌ KEYBOARD ────────────────────────┐</div>
				<Keyboard targetOctave={targetOct} onNoteOn={onKeyboardNoteOn} onNoteOff={onKeyboardNoteOff} />
			</div>
		</footer>
	</div>
</main>

<style>
	main.lab.theme-inv {
		--surf: #000;
		--ink: #fff;
	}
	main.lab:not(.theme-inv) {
		--surf: #fff;
		--ink: #000;
	}
	main.lab {
		--lab-header-stack: 3.15rem;
		color: var(--ink);
		background: var(--surf);
		height: var(--lab-vh, 100vh);
		max-height: var(--lab-vh, 100vh);
		box-sizing: border-box;
		overflow: hidden;
		display: flex;
		flex-direction: column;
	}
	@supports (height: 100dvh) {
		main.lab {
			--lab-vh: 100dvh;
			height: 100dvh;
			max-height: 100dvh;
		}
	}
	:global(html) {
		height: 100%;
		overflow: hidden;
		box-sizing: border-box;
	}
	:global(body) {
		margin: 0;
		height: 100%;
		overflow: hidden;
		font-family: 'JetBrains Mono', 'Courier New', monospace;
		background: #ffffff;
		-webkit-overflow-scrolling: touch;
	}
	.lab-viewport-header {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		z-index: 80;
		background: var(--surf);
		padding-top: env(safe-area-inset-top, 0px);
		box-sizing: border-box;
	}

	.lab-header-grid {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto minmax(0, max-content);
		gap: 0.35rem 0.65rem;
		align-items: center;
		font-size: clamp(0.68rem, 1.45vw, 0.82rem);
		line-height: 1.25;
	}

	.lab-header-meta {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.lab-header-rec {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: flex-end;
		gap: 0.35rem 0.5rem;
	}

	.rec-ascii {
		font-variant-ligatures: none;
		white-space: pre;
		user-select: none;
	}

	.rec-time {
		font-variant-numeric: tabular-nums;
	}

	.lab-header-status {
		text-align: right;
		white-space: nowrap;
	}

	.btn-rec.rec-stop {
		background: var(--ink);
		color: var(--surf);
	}

	.btn-rec:disabled {
		opacity: 0.45;
		cursor: not-allowed;
	}

	.lab-shell {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: column;
		padding: 0.5rem 0.55rem calc(0.45rem + env(safe-area-inset-bottom, 0px));
		padding-top: calc(0.5rem + var(--lab-header-stack) + env(safe-area-inset-top, 0px));
		box-sizing: border-box;
		gap: 0;
	}
	.lab-top {
		flex: 1 1 auto;
		min-height: 0;
		display: flex;
		flex-direction: row;
		align-items: stretch;
		overflow: hidden;
	}
	.rack-pane {
		flex: 1 1 auto;
		min-width: 0;
		min-height: 0;
		overflow-x: hidden;
		overflow-y: auto;
		-webkit-overflow-scrolling: touch;
		margin-right: -1px;
	}
	.tools-pane {
		flex: 0 0 350px;
		width: 350px;
		max-width: 100%;
		min-height: 0;
		overflow-x: hidden;
		overflow-y: auto;
		-webkit-overflow-scrolling: touch;
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
		align-items: stretch;
	}
	.lab-panel {
		border: 1px solid var(--ink);
		background: var(--surf);
		box-sizing: border-box;
	}
	.in {
		padding: 0.4rem;
	}
	.rack-stack {
		display: grid;
		align-content: start;
		gap: 0.35rem;
	}
	.tools-views {
		border: 1px solid var(--ink);
		padding: 0.38rem;
		background: var(--surf);
		flex-shrink: 0;
		min-width: 0;
		max-width: 100%;
		overflow-x: hidden;
		box-sizing: border-box;
	}
	.tools-views :global(.viz .plot-slot) {
		max-height: min(130px, 26vh);
	}
	.tools-global-head {
		margin-bottom: 0.15rem;
	}
	.title {
		margin-bottom: 0.3rem;
	}
	.kb-title {
		margin-bottom: 0.2rem;
	}
	.kb-title-compact {
		display: none;
	}
	.rack-title-compact {
		display: none;
	}
	/* Same viewport as single-octave keyboard (`Keyboard.svelte` MOBILE_KB_MQ) */
	@media (max-width: 920px), (max-height: 520px) and (orientation: landscape) {
		.kb-title-wide {
			display: none;
		}
		.kb-title-compact {
			display: block;
			white-space: nowrap;
			max-width: 100%;
			font-size: clamp(11px, 2.9vw, 1rem);
			line-height: 1;
		}
		.rack-title-wide {
			display: none;
		}
		.rack-title-compact {
			display: block;
			white-space: nowrap;
			max-width: 100%;
			font-size: clamp(11px, 2.85vw, 1rem);
			line-height: 1;
		}
	}
	.mono {
		font-variant-numeric: tabular-nums;
		font-family: inherit;
	}
	.btn {
		border: 1px solid var(--ink);
		background: var(--surf);
		color: var(--ink);
		font: inherit;
		padding: 0.15rem 0.35rem;
		font-family: inherit;
		min-height: 2.25rem;
	}
	.btn.flash,
	.btn:active {
		background: var(--ink);
		color: var(--surf);
	}
	.btn.muted {
		background: var(--ink);
		color: var(--surf);
	}
	.btn.slim {
		padding: 0.08rem 0.4rem;
		font-size: 0.7rem;
	}
	.row {
		display: flex;
		gap: 0.25rem;
		align-items: center;
		flex-wrap: wrap;
	}
	.meter-row {
		display: flex;
		align-items: flex-end;
		gap: 0.5rem;
		font-size: 0.75rem;
		font-family: inherit;
		flex-wrap: wrap;
	}
	.master-param {
		flex: 1;
		min-width: 10rem;
		--fg-slot: var(--ink);
		--surface-slot: var(--surf);
	}
	.peak-wrap {
		position: relative;
		width: 4px;
		height: 3.25rem;
		border: 1px solid var(--ink);
		background: var(--surf);
		display: flex;
		flex-direction: column;
		justify-content: flex-end;
		flex-shrink: 0;
	}
	.peak-bar {
		width: 100%;
		background: var(--ink);
		min-height: 0;
		transition: height 35ms linear;
	}
	.peak-bar.clip {
		outline: 1px solid var(--ink);
		outline-offset: 1px;
		background: transparent;
	}
	.peak-cap {
		position: absolute;
		top: 2px;
		left: 0;
		right: 0;
		height: 1px;
		background: transparent;
	}

	.keyboard-pane {
		flex: 0 0 auto;
		position: sticky;
		bottom: 0;
		z-index: 40;
		margin-top: -1px;
		padding-top: 0;
		--keyboard-fg: var(--ink);
	}
	main.lab.theme-inv .keyboard-pane.theme-inv-key {
		--keyboard-fg: #fff;
		outline-offset: -1px;
	}
	.keyboard-scroll {
		width: 100%;
		overflow-x: auto;
		overflow-y: hidden;
		-webkit-overflow-scrolling: touch;
		overscroll-behavior-x: contain;
		box-sizing: border-box;
	}

	.keyboard-scroll :global(.keyboard-shell) {
		min-width: min(100%, 71ch);
	}

	@media (max-width: 1024px) {
		.lab-top {
			flex-direction: column;
		}
		.rack-pane {
			flex: 1 1 auto;
			min-height: min(52vh, 420px);
			margin-right: 0;
			margin-bottom: -1px;
		}
		.tools-pane {
			flex: 1 1 auto;
			width: 100%;
			min-height: min(42vh, 380px);
		}
		.master-param {
			min-width: 0;
		}
	}

	@media (max-width: 640px) {
		main.lab {
			--lab-header-stack: 4.35rem;
		}
		.lab-header-grid {
			grid-template-columns: 1fr;
			grid-template-rows: auto auto;
		}
		.lab-header-meta {
			display: none;
		}
		.lab-header-rec {
			justify-content: flex-start;
			order: -1;
		}
		.lab-header-status {
			text-align: left;
		}
	}

	@media (max-width: 768px) {
		.lab-shell {
			padding-inline: 0.35rem;
		}
		.rack-pane {
			min-height: min(40vh, 320px);
		}
		.tools-pane {
			min-height: min(35vh, 280px);
		}
		.btn {
			min-height: 2.65rem;
			padding-inline: 0.5rem;
		}
		.keyboard-pane {
			padding-bottom: max(0.15rem, env(safe-area-inset-bottom));
		}
	}
</style>
