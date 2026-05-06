<script lang="ts">
import { onDestroy } from 'svelte';
	import { get } from 'svelte/store';
import Keyboard from '$lib/Keyboard.svelte';
	import {
		addOsc,
		audioReady,
		clearPoints,
		engine,
		grid,
		masterGain,
		muted,
		octaveShift,
		oscillators,
		patchOsc,
		removeOsc,
		selectedOsc,
		setPoint
	} from '$lib/audio';
import { metadataLine } from '$lib/ui';

	const GRID_W = 32;
	const GRID_H = 16;
	const TYPES = ['sine', 'square', 'sawtooth', 'triangle', 'custom'];
	let drawing = false;
	let drawValue = true;
	let lastPoint: { x: number; y: number } | null = null;
	let wavePath = $state('');
	let bars = $state<number[]>(Array.from({ length: 32 }, () => 0));
	let flashing = $state(false);
	let raf: number | null = null;

	const bar = (v: number, min: number, max: number, n = 10) => {
		const r = Math.max(0, Math.min(1, (v - min) / (max - min)));
		const on = Math.round(r * n);
		return `${'▓'.repeat(on)}${'░'.repeat(n - on)}`;
	};

	const selected = () => {
		const id = get(selectedOsc);
		return get(oscillators).find((o) => o.id === id) ?? get(oscillators)[0];
	};

	async function startAudio() {
		await engine.start();
		flashing = false;
	}

	function setCell(x: number, y: number, value: boolean) {
		if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return;
		setPoint(x, y, value);
	}

	function paint(x: number, y: number) {
		setCell(x, y, drawValue);
		setCell(x + 1, y, drawValue);
		setCell(x - 1, y, drawValue);
		setCell(x, y + 1, drawValue);
		setCell(x, y - 1, drawValue);
	}

	function drawStart(x: number, y: number) {
		if (selected()?.type !== 'custom') return;
		drawValue = !get(grid)[y][x];
		drawing = true;
		lastPoint = { x, y };
		paint(x, y);
	}

	function drawMove(x: number, y: number) {
		if (!drawing || selected()?.type !== 'custom') return;
		const p = lastPoint;
		if (!p) {
			paint(x, y);
			lastPoint = { x, y };
			return;
		}
		const steps = Math.max(Math.abs(x - p.x), Math.abs(y - p.y), 1);
		for (let i = 0; i <= steps; i += 1) {
			const xi = Math.round(p.x + ((x - p.x) * i) / steps);
			const yi = Math.round(p.y + ((y - p.y) * i) / steps);
			paint(xi, yi);
		}
		lastPoint = { x, y };
	}

	function drawStop() {
		drawing = false;
		lastPoint = null;
	}

	function primitive(type: string) {
		const a = Array.from({ length: GRID_H }, () => Array.from({ length: GRID_W }, () => '·'));
		for (let x = 0; x < GRID_W; x += 1) {
			const t = x / (GRID_W - 1);
			let yv = 0.5;
			if (type === 'sine') yv = (Math.sin(t * Math.PI * 2) + 1) / 2;
			if (type === 'square') yv = t < 0.5 ? 0.2 : 0.8;
			if (type === 'triangle') yv = t < 0.5 ? t * 2 : 2 - t * 2;
			if (type === 'sawtooth') yv = t;
			const y = GRID_H - 1 - Math.round(yv * (GRID_H - 1));
			a[y][x] = '■';
		}
		return a.map((r) => r.join('')).join('\n');
	}

	function tick() {
		const wave = engine.getWave() as Float32Array;
		if (wave.length) {
			const step = Math.max(1, Math.floor(wave.length / 120));
			const pts = [];
			let px = 0;
			for (let i = 0; i < wave.length && px <= 600; i += step) {
				pts.push(`${(px / 120) * 600},${60 - wave[i] * 50}`);
				px += 1;
			}
			wavePath = pts.join(' ');
		}
		const fft = engine.getFFT();
		if (fft.length) {
			const next: number[] = [];
			const step = Math.max(1, Math.floor(fft.length / 32));
			for (let i = 0; i < 32; i += 1) {
				const db = (fft as Float32Array)[i * step] ?? -120;
				next.push(Math.max(0, Math.min(1, (db + 120) / 120)));
			}
			bars = next;
		}
		raf = requestAnimationFrame(tick);
	}

	$effect(() => {
		const unsubs = [
			masterGain.subscribe((v) => engine.setMaster(v)),
			muted.subscribe((m) => engine.applyMute(m)),
			grid.subscribe((g) => engine.setCustomFromGrid(g))
		];
		return () => unsubs.forEach((u) => u());
	});

	$effect(() => {
		flashing = !get(audioReady);
	});

	$effect(() => {
		raf = requestAnimationFrame(tick);
		return () => raf && cancelAnimationFrame(raf);
	});

	onDestroy(() => {
		engine.dispose();
	});
</script>

<svelte:window onmouseup={drawStop} onmouseleave={drawStop} />

<main class="lab">
	<section class="work panel">
		<div class="top">
			<div class="panel in">
				<div class="title">┌ OSC STACK ─────────────────────────────┐</div>
				{#each $oscillators as o (o.id)}
					<div class="row" class:selected={o.id === $selectedOsc}>
						<button class="btn" onclick={() => selectedOsc.set(o.id)}>[S]</button>
						<button class="btn" onclick={() => patchOsc(o.id, { type: TYPES[(TYPES.indexOf(o.type) + 1) % TYPES.length] })}>{o.type}</button>
						<button class="btn" onclick={() => patchOsc(o.id, { gain: Math.max(0, o.gain - 0.05) })}>-</button>
						<div>VOL [{bar(o.gain, 0, 1)}] {Math.round(o.gain * 100)}%</div>
						<button class="btn" onclick={() => patchOsc(o.id, { gain: Math.min(1, o.gain + 0.05) })}>+</button>
						<button class="btn" onclick={() => patchOsc(o.id, { detune: o.detune - 10 })}>-</button>
						<div>DTN [{bar(o.detune, -1200, 1200)}] {o.detune}</div>
						<button class="btn" onclick={() => patchOsc(o.id, { detune: o.detune + 10 })}>+</button>
						<button class="btn" onclick={() => removeOsc(o.id)}>[X]</button>
					</div>
				{/each}
				<button class="btn" onclick={addOsc}>[ + OSC ]</button>
			</div>
			<div class="panel in">
				<div class="title">┌ MASTER OSCILLOSCOPE ──────────────────┐</div>
				<svg viewBox="0 0 600 120" class="chart">
					<rect x="0" y="0" width="600" height="120" fill="white" stroke="black" />
					{#if wavePath}<polyline points={wavePath} fill="none" stroke="black" stroke-width="1" />{/if}
				</svg>
				<div class="title">┌ SPECTRUM ANALYSER ────────────────────┐</div>
				<svg viewBox="0 0 600 100" class="chart">
					<rect x="0" y="0" width="600" height="100" fill="white" stroke="black" />
					{#each bars as b, i (i)}
						<rect x={i * 18 + 8} y={95 - b * 85} width="12" height={b * 85} fill="black" />
					{/each}
				</svg>
			</div>
		</div>

		<div class="panel in">
			<div class="title">┌ WAVETABLE EDITOR 32x16 ───────────────┐</div>
			{#if selected()?.type === 'custom'}
				<div class="grid-wrap">
					<div>Y16</div>
					<div class="grid">
						{#each $grid as row, y (y)}
							<div class="line">
								{#each row as c, x (x)}
									<button class="cell" class:on={c} onmousedown={() => drawStart(x, y)} onmouseenter={() => drawMove(x, y)}>{c ? '■' : '·'}</button>
								{/each}
							</div>
						{/each}
					</div>
					<div>X32</div>
				</div>
				<div class="row2">
					<button class="btn" onclick={clearPoints}>CLEAR</button>
				</div>
			{:else}
				<pre>{primitive(selected()?.type ?? 'sine')}</pre>
			{/if}
		</div>

		<div class="panel in">
			<div class="title">┌ KEYBOARD (Z S X D C V G B N J M) ─────┐</div>
			<Keyboard />
		</div>
	</section>

	<aside class="ctrl panel">
		<div class="title">┌ GLOBAL ────────────────┐</div>
		<div>{metadataLine}</div>
		<button class="btn" class:flash={flashing} onclick={startAudio}>{$audioReady ? 'AUDIO READY' : 'START AUDIO'}</button>
		<div>OCTAVE: {$octaveShift >= 0 ? `+${$octaveShift}` : $octaveShift}</div>
		<div class="row2">
			<button class="btn" onclick={() => octaveShift.update((v) => v - 1)}>-1</button>
			<button class="btn" onclick={() => octaveShift.update((v) => v + 1)}>+1</button>
		</div>
		<div>MASTER [{bar($masterGain, 0, 1, 16)}] {Math.round($masterGain * 100)}%</div>
		<div class="row2">
			<button class="btn" onclick={() => masterGain.update((v) => Math.max(0, Number((v - 0.05).toFixed(2))))}>-</button>
			<button class="btn" onclick={() => masterGain.update((v) => Math.min(1, Number((v + 0.05).toFixed(2))))}>+</button>
			<button class="btn" onclick={() => muted.update((m) => !m)}>{$muted ? 'UNMUTE' : 'MUTE'}</button>
		</div>
	</aside>
</main>

<style>
	:global(body){margin:0;background:#fff;color:#000;font-family:'JetBrains Mono','Courier New',monospace}
	.lab{min-height:100vh;display:grid;grid-template-columns:4fr 1fr;gap:.6rem;padding:.6rem}
	.panel{border:1px solid #000;padding:.45rem;background:#fff}
	.in{padding:.4rem}
	.title{margin-bottom:.3rem}
	.work{display:grid;grid-template-rows:auto 1fr auto;gap:.6rem}
	.top{display:grid;grid-template-columns:1.3fr 1fr;gap:.6rem}
	.row{display:grid;grid-template-columns:auto auto auto 1fr auto auto 1fr auto auto;gap:.2rem;align-items:center;padding:.15rem;border:1px solid transparent}
	.row.selected{border-color:#000}
	.row2{display:flex;gap:.25rem;align-items:center}
	.btn{border:1px solid #000;background:#fff;color:#000;font:inherit;padding:.15rem .35rem}
	.btn:active,.btn.flash{background:#000;color:#fff}
	.chart{width:100%;height:auto;margin-bottom:.35rem}
	.grid-wrap{display:grid;grid-template-columns:auto 1fr auto;gap:.5rem;align-items:start}
	.grid{overflow:auto}
	.line{display:grid;grid-template-columns:repeat(32,1ch)}
	.cell{border:0;background:transparent;color:#000;padding:0;height:1.08em;font:inherit}
	.cell.on{font-weight:700}
	.ctrl{display:grid;align-content:start;gap:.45rem}
	@media (max-width:1100px){.lab{grid-template-columns:1fr}.top{grid-template-columns:1fr}}
</style>
