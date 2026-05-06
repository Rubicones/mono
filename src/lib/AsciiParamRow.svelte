<script lang="ts">
	/**
	 * Textured block-char bar (█▓▒░), pointer drag + inline numeric edit.
	 * Interaction uses Pointer Events (covers mouse down/move/up + touch).
	 */
	const BAR_LEN = 32;

	let {
		label,
		value,
		min,
		max,
		integer = false,
		step,
		disabled = false,
		format,
		parse,
		onCommit,
		labelClass = ''
	}: {
		label: string;
		value: number;
		min: number;
		max: number;
		integer?: boolean;
		step?: number;
		disabled?: boolean;
		format: (v: number) => string;
		parse: (raw: string) => number | null;
		onCommit: (v: number) => void;
		labelClass?: string;
	} = $props();

	let dragging = $state(false);
	let editing = $state(false);
	let draft = $state('');
	let inp: HTMLInputElement | null = $state(null);

	function clampLoHi(x: number) {
		let v = Math.max(min, Math.min(max, x));
		if (integer) v = Math.round(v);
		if (step !== undefined && step > 0) v = Math.round(v / step) * step;
		return Math.max(min, Math.min(max, v));
	}

	function fracToVal(frac: number) {
		const f = Math.max(0, Math.min(1, frac));
		return clampLoHi(min + f * (max - min));
	}

	/** Exactly BAR_LEN glyphs between brackets; density follows value (█▓ = active, ▒░ = field). */
	function barTexture(v: number) {
		const span = Math.max(max - min, 1e-12);
		const r = Math.max(0, Math.min(1, (v - min) / span));
		const edge = r * BAR_LEN;
		let inner = '';
		for (let i = 0; i < BAR_LEN; i += 1) {
			const overlap = Math.min(i + 1, edge) - i;
			const ratio = Math.max(0, Math.min(1, overlap));

			if (ratio >= 0.88) {
				inner += i % 3 === 1 ? '▓' : '█';
			} else if (ratio >= 0.45) {
				inner += '▓';
			} else if (ratio >= 0.12) {
				inner += '▒';
			} else if (ratio > 0.004) {
				inner += '░';
			} else {
				inner += i % 2 === 0 ? '▒' : '░';
			}
		}
		return `[${inner}]`;
	}

	function applyClientX(cx: number, rect: DOMRect) {
		const frac = (cx - rect.left) / rect.width;
		onCommit(fracToVal(frac));
	}

	function trackDown(e: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (disabled || editing) return;
		e.currentTarget.setPointerCapture(e.pointerId);
		dragging = true;
		applyClientX(e.clientX, e.currentTarget.getBoundingClientRect());
	}

	function trackMove(e: PointerEvent & { currentTarget: HTMLDivElement }) {
		if (!dragging || disabled || editing) return;
		applyClientX(e.clientX, e.currentTarget.getBoundingClientRect());
	}

	function trackUp(e: PointerEvent & { currentTarget: HTMLDivElement }) {
		dragging = false;
		try {
			e.currentTarget.releasePointerCapture(e.pointerId);
		} catch {
			//
		}
	}

	function openEdit(e: MouseEvent) {
		e.stopPropagation();
		if (disabled) return;
		draft = format(value);
		editing = true;
		queueMicrotask(() => {
			inp?.focus();
			inp?.select();
		});
	}

	function commitEdit() {
		const n = parse(draft.trim());
		if (n !== null && Number.isFinite(n)) onCommit(clampLoHi(n));
		editing = false;
	}

	function cancelEdit() {
		editing = false;
	}

	function onInpKey(e: KeyboardEvent) {
		if (e.key === 'Enter') commitEdit();
		else if (e.key === 'Escape') cancelEdit();
	}
</script>

<div class="param-row" class:disabled aria-disabled={disabled || undefined}>
	<div class={`lab ${labelClass}`}>{label}</div>
	<div
		class="bar-track"
		class:nopointer={editing}
		role="slider"
		tabindex="-1"
		aria-valuemin={min}
		aria-valuemax={max}
		aria-valuenow={value}
		aria-label={label}
		onpointerdown={trackDown}
		onpointermove={trackMove}
		onpointerup={trackUp}
		onpointercancel={trackUp}
	>
		<pre class="bar-pre" aria-hidden="true">{barTexture(value)}</pre>
	</div>
	<div class="val-cell">
		{#if editing}
			<input
				bind:this={inp}
				type="text"
				class="val-inp mono"
				size={Math.max(6, draft.length + 1)}
				bind:value={draft}
				data-ascii-edit
				onkeydown={onInpKey}
				onblur={commitEdit}
				onmousedown={(e) => e.stopPropagation()}
				onpointerdown={(e) => e.stopPropagation()}
			/>
		{:else}
			<button type="button" class="val-btn mono" onclick={openEdit}>{format(value)}</button>
		{/if}
	</div>
</div>

<style>
	.param-row {
		display: grid;
		grid-template-columns: 2.2rem max-content max-content;
		gap: 0.35rem;
		align-items: center;
		justify-content: start;
		justify-self: start;
		width: fit-content;
		max-width: 100%;
		font-family: 'JetBrains Mono', 'Courier New', Courier, monospace;
		font-size: inherit;
		line-height: 1;
		min-height: 1.42rem;
	}
	.param-row.disabled {
		opacity: 0.42;
		pointer-events: none;
	}
	.lab {
		font: inherit;
	}
	.bar-track {
		border: 1px solid var(--fg-slot, #000);
		background: var(--surface-slot, #fff);
		padding: 0 0.2rem;
		cursor: ew-resize;
		user-select: none;
		touch-action: none;
		justify-self: start;
		width: max-content;
		max-width: 100%;
		overflow: hidden;
		box-shadow: none;
		outline: none;
	}
	.bar-track.nopointer {
		cursor: default;
		pointer-events: none;
	}
	.bar-pre {
		margin: 0;
		font-family: 'JetBrains Mono', 'Courier New', Courier, monospace;
		font-size: 0.58rem;
		line-height: 1;
		letter-spacing: 0;
		white-space: pre;
		overflow: hidden;
		text-overflow: clip;
		pointer-events: none;
		tab-size: 1;
	}
	.val-cell {
		justify-self: start;
		width: max-content;
		min-width: 0;
	}
	.val-btn {
		display: block;
		width: max-content;
		max-width: 100%;
		border: 1px solid var(--fg-slot, #000);
		background: var(--surface-slot, #fff);
		color: var(--fg-slot, #000);
		font-family: 'JetBrains Mono', 'Courier New', Courier, monospace;
		font-size: 0.68rem;
		padding: 0.1rem 0.25rem;
		text-align: right;
		cursor: text;
		box-shadow: none;
		outline: none;
		border-radius: 0;
	}
	.val-btn:focus-visible {
		outline: 1px solid var(--fg-slot, #000);
		outline-offset: 1px;
	}
	.val-inp {
		box-sizing: content-box;
		width: auto;
		min-width: 0;
		field-sizing: content;
		border: 1px solid var(--fg-slot, #000);
		background: var(--surface-slot, #fff);
		color: var(--fg-slot, #000);
		font-family: 'JetBrains Mono', 'Courier New', Courier, monospace;
		font-size: 0.68rem;
		padding: 0.1rem 0.25rem;
		text-align: right;
		box-shadow: none;
		outline: none;
		border-radius: 0;
		-webkit-appearance: none;
		appearance: none;
	}
	.val-inp:focus {
		outline: none;
		box-shadow: none;
	}
	.mono {
		font-variant-numeric: tabular-nums;
	}

	@media (max-width: 768px), (hover: none) and (pointer: coarse) {
		.param-row {
			min-height: 2.6rem;
			gap: 0.4rem;
		}
		.bar-track {
			min-height: 44px;
			padding-block: 0.35rem;
			display: flex;
			align-items: center;
		}
		.bar-pre {
			font-size: 0.64rem;
		}
		.val-btn {
			min-height: 44px;
			padding-block: 0.25rem;
			display: inline-flex;
			align-items: center;
			justify-content: flex-end;
		}
		.val-inp {
			min-height: 44px;
			padding-block: 0.35rem;
		}
	}
</style>
