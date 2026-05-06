<script lang="ts">
	import AsciiParamRow from '$lib/AsciiParamRow.svelte';
	import {
		FX_DELAY_MS_MAX,
		FX_DELAY_MS_MIN,
		fxBitDepth,
		fxBitOn,
		fxDelayTimeMs,
		fxDlyOn,
		fxReverbRoom,
		fxRvbOn
	} from '$lib/audioEngine';

	let { invert = false }: { invert?: boolean } = $props();

	function parseUnit01(s: string): number | null {
		const t = s.trim();
		const pct = t.includes('%');
		const n = parseFloat(t.replace(/%/g, '').replace(/,/g, '.'));
		if (!Number.isFinite(n)) return null;
		if (pct) return n / 100;
		if (n > 1) return n / 100;
		return n;
	}

	function parseBitDepth(s: string): number | null {
		const n = parseFloat(s.trim().replace(/,/g, '.'));
		if (!Number.isFinite(n)) return null;
		return n;
	}

	function parseDelayMs(s: string): number | null {
		const n = parseFloat(s.replace(/ms/gi, '').replace(/,/g, '.').trim());
		return Number.isFinite(n) ? n : null;
	}
</script>

<div class="fx" class:theme-inv-root={invert}>
	<div class="ascii-head">
		<span class="ascii-head-wide">┌ FX RACK ─────────────────────────────────┐</span>
		<span class="ascii-head-compact">┌ FX RACK ──────────────────┐</span>
	</div>

	<!-- Bitcrusher -->
	<div class="fx-mod" class:muted={!$fxBitOn}>
		<div class="row-head">
			<span class="name">BIT</span>
			<button
				type="button"
				class="tog"
				class:active={$fxBitOn}
				onclick={() => fxBitOn.update((x) => !x)}
				aria-pressed={$fxBitOn}
			>
				[ {$fxBitOn ? 'ON ' : 'OFF'} ]
			</button>
		</div>
		<AsciiParamRow
			label="DEPTH"
			value={$fxBitDepth}
			min={1}
			max={8}
			integer={true}
			format={(v) => String(Math.round(v))}
			parse={parseBitDepth}
			onCommit={(v) => fxBitDepth.set(v)}
		/>
	</div>

	<!-- Delay -->
	<div class="fx-mod" class:muted={!$fxDlyOn}>
		<div class="row-head">
			<span class="name">DLY</span>
			<button
				type="button"
				class="tog"
				class:active={$fxDlyOn}
				onclick={() => fxDlyOn.update((x) => !x)}
				aria-pressed={$fxDlyOn}
			>
				[ {$fxDlyOn ? 'ON ' : 'OFF'} ]
			</button>
		</div>
		<AsciiParamRow
			label="TIME"
			value={$fxDelayTimeMs}
			min={FX_DELAY_MS_MIN}
			max={FX_DELAY_MS_MAX}
			integer={true}
			format={(v) => `${Math.round(v)} ms`}
			parse={parseDelayMs}
			onCommit={(v) => fxDelayTimeMs.set(v)}
		/>
	</div>

	<!-- Reverb -->
	<div class="fx-mod" class:muted={!$fxRvbOn}>
		<div class="row-head">
			<span class="name">RVB</span>
			<button
				type="button"
				class="tog"
				class:active={$fxRvbOn}
				onclick={() => fxRvbOn.update((x) => !x)}
				aria-pressed={$fxRvbOn}
			>
				[ {$fxRvbOn ? 'ON ' : 'OFF'} ]
			</button>
		</div>
		<AsciiParamRow
			label="ROOM"
			value={$fxReverbRoom}
			min={0}
			max={1}
			format={(v) => `${Math.round(v * 100)}%`}
			parse={parseUnit01}
			onCommit={(v) => fxReverbRoom.set(v)}
		/>
	</div>
</div>

<style>
	.fx {
		display: grid;
		gap: 0.45rem;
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
	.fx-mod {
		display: grid;
		gap: 0.3rem;
		border: 1px solid var(--ink);
		padding: 0.38rem;
		background: var(--surf);
		transition:
			opacity 0.08s linear,
			background 0.08s linear;
	}
	.fx-mod.muted {
		opacity: 0.52;
		background: rgba(0, 0, 0, 0.045);
	}
	.fx.theme-inv-root .fx-mod.muted {
		background: rgba(255, 255, 255, 0.06);
	}
	.row-head {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 0.5rem;
	}
	.name {
		font: inherit;
		font-weight: 600;
		letter-spacing: 0.04em;
	}
	.tog {
		border: 1px solid var(--ink);
		background: var(--surf);
		color: var(--ink);
		font: inherit;
		height: 1.35rem;
		padding: 0 0.35rem;
		cursor: pointer;
		flex-shrink: 0;
	}
	.tog.active {
		background: var(--ink);
		color: var(--surf);
	}
</style>
