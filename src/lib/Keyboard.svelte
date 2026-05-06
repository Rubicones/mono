<script lang="ts">
	import { browser } from '$app/environment';
	import * as Tone from 'tone';
	import { onDestroy } from 'svelte';
	import { get, writable } from 'svelte/store';
	import asciiMobileRaw from './keyboard_mobile.txt?raw';

	type KeyDef = {
		id: string;
		note: string;
		key?: string;
		type: 'white' | 'black';
		x: number;
		y: number;
		w: number;
		h: number;
	};

	let {
		targetOctave = 4,
		onNoteOn = undefined,
		onNoteOff = undefined
	}: {
		targetOctave?: number;
		onNoteOn?: (note: string) => void | Promise<void>;
		onNoteOff?: (note: string) => void;
	} = $props();

	/** Two octaves of naturals matching ASCII_TEMPLATE (CD…B per row). */
	function buildWhiteKeys(baseO: number): KeyDef[] {
		const letters = ['a', 's', 'd', 'f', 'g', 'h', 'j', 'k', 'z', 'x', 'c', 'v', 'b', 'n'];
		return Array.from({ length: 14 }, (_, i) => {
			const scale = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
			const octave = baseO + Math.floor(i / 7);
			const noteName = scale[i % 7];
			return {
				id: `w-${i}`,
				note: `${noteName}${octave}`,
				key: letters[i],
				type: 'white' as const,
				x: i * 5,
				y: 6,
				w: 5,
				h: 8
			};
		});
	}

	/** Character columns for flats on the ASCII art (matches original piano layout file). */
	const BLACK_X = [3, 8, 18, 23, 28, 38, 43, 53, 58, 63];

	/** Matches first octave of desktop art; aligns with `./keyboard_mobile.txt` (36ch wide). */
	const BLACK_X_ONE_OCT = [3, 8, 18, 23, 28];

	function buildWhiteKeysOneOct(baseO: number): KeyDef[] {
		const letters = ['a', 's', 'd', 'f', 'g', 'h', 'j'];
		const scale = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
		return scale.map((n, i) => ({
			id: `mw-${i}`,
			note: `${n}${baseO}`,
			key: letters[i],
			type: 'white' as const,
			x: i * 5,
			y: 6,
			w: 5,
			h: 8
		}));
	}

	function buildBlackKeysOneOct(baseO: number): KeyDef[] {
		const sharpPairs: { name: string; key: string }[] = [
			{ name: 'C#', key: 'w' },
			{ name: 'D#', key: 'e' },
			{ name: 'F#', key: 't' },
			{ name: 'G#', key: 'y' },
			{ name: 'A#', key: 'u' }
		];
		return BLACK_X_ONE_OCT.map((x, i) => ({
			id: `mb-${i}`,
			note: `${sharpPairs[i].name}${baseO}`,
			key: sharpPairs[i].key,
			type: 'black' as const,
			x,
			y: 0,
			w: 5,
			h: 9
		}));
	}

	function buildBlackKeys(baseO: number): KeyDef[] {
		const sharpPairs: { name: string; key: string }[] = [
			{ name: 'C#', key: 'w' },
			{ name: 'D#', key: 'e' },
			{ name: 'F#', key: 't' },
			{ name: 'G#', key: 'y' },
			{ name: 'A#', key: 'u' },
			{ name: 'C#', key: 'o' },
			{ name: 'D#', key: 'p' },
			{ name: 'F#', key: '[' },
			{ name: 'G#', key: ']' },
			{ name: 'A#', key: '\\' }
		];
		return BLACK_X.map((x, i) => ({
			id: `b-${i}`,
			note: `${sharpPairs[i].name}${baseO + Math.floor(i / 5)}`,
			key: sharpPairs[i].key,
			type: 'black' as const,
			x,
			y: 0,
			w: 5,
			h: 9
		}));
	}

	/** Physical keyboard (QWERTY) → binding char; avoids `event.key` dead-zones under some IME/layouts */
	const POINTER_CODE_TO_CHAR: Record<string, string> = {
		KeyA: 'a',
		KeyW: 'w',
		KeyS: 's',
		KeyE: 'e',
		KeyD: 'd',
		KeyF: 'f',
		KeyT: 't',
		KeyG: 'g',
		KeyY: 'y',
		KeyH: 'h',
		KeyU: 'u',
		KeyJ: 'j',
		KeyK: 'k',
		KeyZ: 'z',
		KeyX: 'x',
		KeyC: 'c',
		KeyV: 'v',
		KeyB: 'b',
		KeyN: 'n',
		KeyO: 'o',
		KeyP: 'p',
		BracketLeft: '[',
		BracketRight: ']',
		Backslash: '\\',
		IntlBackslash: '\\'
	};

	const ASCII_TEMPLATE = `   ┌───┐┌───┐     ┌───┐┌───┐┌───┐     ┌───┐┌───┐     ┌───┐┌───┐┌───┐   
   │   ││   │     │   ││   ││   │     │   ││   │     │   ││   ││   │   
   │   ││   │     │   ││   ││   │     │   ││   │     │   ││   ││   │   
   │   ││   │     │   ││   ││   │     │   ││   │     │   ││   ││   │   
   │   ││   │     │   ││   ││   │     │   ││   │     │   ││   ││   │   
┌──│   ││   │──┬──│   ││   ││   │──┬──│   ││   │──┬──│   ││   ││   │──┐
│  │   ││   │  │  │   ││   ││   │  │  │   ││   │  │  │   ││   ││   │  │
│  │   ││   │  │  │   ││   ││   │  │  │   ││   │  │  │   ││   ││   │  │
│  └───┘└───┘  │  └───┘└───┘└───┘  │  └───┘└───┘  │  └───┘└───┘└───┘  │
│    │    │    │    │    │    │    │    │    │    │    │    │    │    │
│    │    │    │    │    │    │    │    │    │    │    │    │    │    │
│    │    │    │    │    │    │    │    │    │    │    │    │    │    │
│    │    │    │    │    │    │    │    │    │    │    │    │    │    │
└────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┴────┘`;

	const ASCII_TEMPLATE_MOBILE = String(asciiMobileRaw)
		.replace(/\r\n/g, '\n')
		.replace(/\n+$/, '');
	const MOBILE_STAGE_CH =
		ASCII_TEMPLATE_MOBILE.indexOf('\n') !== -1
			? ASCII_TEMPLATE_MOBILE.split('\n')[0].length
			: ASCII_TEMPLATE_MOBILE.length;

	/** Wider than 768px still fails on phone landscape; short landscape strips need one octave too. */
	const MOBILE_KB_MQ = '(max-width: 920px), (max-height: 520px) and (orientation: landscape)';

	let useMobileKb = $state(false);
	$effect(() => {
		if (!browser) return;
		const mq = window.matchMedia(MOBILE_KB_MQ);
		const sync = () => {
			useMobileKb = mq.matches;
		};
		sync();
		mq.addEventListener('change', sync);
		return () => mq.removeEventListener('change', sync);
	});

	let whiteKeys = $derived.by(() =>
		useMobileKb ? buildWhiteKeysOneOct(targetOctave) : buildWhiteKeys(targetOctave)
	);
	let blackKeys = $derived.by(() =>
		useMobileKb ? buildBlackKeysOneOct(targetOctave) : buildBlackKeys(targetOctave)
	);
	let allKeys = $derived([...whiteKeys, ...blackKeys]);

	const pressedIds = writable<string[]>([]);

	let synth: Tone.PolySynth<Tone.Synth> | null = null;
	let started = false;
	let mounted = false;

	function getSynth() {
		if (!browser) return null;
		if (synth) return synth;
		synth = new Tone.PolySynth(Tone.Synth, {
			volume: -10,
			oscillator: { type: 'sine' }
		}).toDestination();
		return synth;
	}

	async function ensureAudioStarted() {
		if (!browser || !mounted) return false;
		const activeSynth = getSynth();
		if (!activeSynth) return false;
		if (started) return true;
		await Tone.start();
		started = true;
		return true;
	}

	function setPressedId(id: string, on: boolean) {
		pressedIds.update((ids) => {
			if (on) {
				if (ids.includes(id)) return ids;
				return [...ids, id];
			}
			return ids.filter((item) => item !== id);
		});
	}

	async function pressKey(key: KeyDef) {
		setPressedId(key.id, true);
		if (browser && mounted) {
			try {
				if (Tone.context.state !== 'running') {
					await Tone.start();
				}
			} catch {
				// Keep visual feedback even if context resume fails.
			}
		}
		if (onNoteOn) {
			try {
				await onNoteOn(key.note);
			} catch {
				// Keep visual pressed state even if external audio fails.
			}
			return;
		}
		const ready = await ensureAudioStarted();
		if (!ready) return;
		getSynth()?.triggerAttack(key.note);
	}

	function releaseKey(key: KeyDef) {
		setPressedId(key.id, false);
		if (onNoteOff) {
			onNoteOff(key.note);
			return;
		}
		if (!started) return;
		getSynth()?.triggerRelease(key.note);
	}

	function defsSnapshot() {
		return useMobileKb
			? [...buildWhiteKeysOneOct(targetOctave), ...buildBlackKeysOneOct(targetOctave)]
			: [...buildWhiteKeys(targetOctave), ...buildBlackKeys(targetOctave)];
	}

	function releaseAll() {
		const ids = get(pressedIds);
		getSynth()?.releaseAll();
		pressedIds.set([]);
		if (ids.length === 0) return;
		if (onNoteOff) {
			const defs = defsSnapshot();
			for (const id of ids) {
				const kd = defs.find((d) => d.id === id);
				if (kd) onNoteOff(kd.note);
			}
		}
	}

	function resolveBinding(ev: KeyboardEvent): KeyDef | undefined {
		const codeMapped = ev.code ? POINTER_CODE_TO_CHAR[ev.code] : undefined;
		if (codeMapped !== undefined) {
			const hitByCode = allKeys.find((item) => item.key === codeMapped);
			if (hitByCode) return hitByCode;
		}
		if (ev.ctrlKey || ev.metaKey || ev.altKey) return undefined;
		if (!ev.key) return undefined;
		if (/^[a-zA-Z]$/.test(ev.key)) {
			const ch = ev.key.toLowerCase();
			return allKeys.find((item) => item.key === ch);
		}
		const punctLookup: Record<string, true> = { '[': true, ']': true, '\\': true };
		const p = punctLookup[ev.key] ? ev.key : undefined;
		return p !== undefined ? allKeys.find((item) => item.key === p) : undefined;
	}

	function shouldIgnoreTypingTarget(ev: KeyboardEvent): boolean {
		const raw = ev.target;
		if (typeof HTMLElement === 'undefined') return false;
		if (!raw || !(raw instanceof HTMLElement)) return false;
		// Do not block when a <select> is focused — it would mute the entire computer-keyboard
		// layer after using LFO / oscillator type menus. Note keys use preventDefault when mapped.
		if (['INPUT', 'TEXTAREA'].includes(raw.nodeName)) return true;
		return Boolean(raw.closest('[contenteditable="true"],[contenteditable]'));
	}

	function handleKeydown(event: KeyboardEvent) {
		if (shouldIgnoreTypingTarget(event)) return;
		if (event.repeat) return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const mapped = resolveBinding(event);
		if (!mapped) return;
		event.preventDefault();
		void pressKey(mapped);
	}

	function handleKeyup(event: KeyboardEvent) {
		if (shouldIgnoreTypingTarget(event)) return;
		if (event.ctrlKey || event.metaKey || event.altKey) return;
		const mapped = resolveBinding(event);
		if (!mapped) return;
		event.preventDefault();
		releaseKey(mapped);
	}

	function isKeyActive(key: KeyDef) {
		return $pressedIds.includes(key.id);
	}

	/** Only mouse “slipped outside” cleanup — touch pointerup must not release other fingers’ notes. */
	function handleWindowPointerUp(event: PointerEvent) {
		if (event.pointerType === 'mouse' && event.button === 0) {
			releaseAll();
		}
	}

	function pointerDownOnKey(ev: PointerEvent, key: KeyDef) {
		const el = ev.currentTarget;
		if (el instanceof HTMLElement) {
			try {
				el.setPointerCapture(ev.pointerId);
			} catch {
				// ignore
			}
		}
		if (ev.pointerType === 'touch') ev.preventDefault();
		void pressKey(key);
	}

	function pointerUpOnKey(ev: PointerEvent, key: KeyDef) {
		const el = ev.currentTarget;
		if (el instanceof HTMLElement) {
			try {
				el.releasePointerCapture(ev.pointerId);
			} catch {
				// ignore
			}
		}
		releaseKey(key);
	}

	function fillBlock(width: number, height: number) {
		const row = '░'.repeat(width);
		return Array.from({ length: height }, () => row).join('\n');
	}

	$effect(() => {
		mounted = true;
		return () => {
			mounted = false;
		};
	});

	onDestroy(() => {
		releaseAll();
		synth?.dispose();
		synth = null;
	});
</script>

<svelte:window
	onkeydown={handleKeydown}
	onkeyup={handleKeyup}
	onpointerup={handleWindowPointerUp}
/>

<section class="keyboard-shell" class:using-mobile-art={useMobileKb}>
	<div
		class="stage"
		class:stage-mobile={useMobileKb}
		style={useMobileKb ? `--stage-ch:${MOBILE_STAGE_CH}` : `--stage-ch:71`}
	>
		<pre class="ghost" aria-label="ASCII keyboard">{useMobileKb
			? ASCII_TEMPLATE_MOBILE
			: ASCII_TEMPLATE}</pre>

		<div class="fill-layer" aria-hidden="true">
			{#each whiteKeys as key (key.id)}
				<pre
				class="key-fill white-fill"
				class:active={isKeyActive(key)}
				style={`left:${key.x}ch;top:${key.y}em;width:calc(${key.w}ch - 1px);height:calc(${key.h}em - 1px);`}
				>
{fillBlock(key.w, key.h)}</pre
				>
			{/each}

			{#each blackKeys as key (key.id)}
				<pre
					class="key-fill black-fill"
					class:active={isKeyActive(key)}
					style={`left:${key.x}ch;top:${key.y}em;width:calc(${key.w}ch - 7px);height:calc(${key.h}em - 14px);`}
				>
{fillBlock(key.w, key.h)}</pre
				>
			{/each}
		</div>

		<div class="hit-layer" aria-hidden="true">
			<div class="white-hit-row">
				{#each whiteKeys as key (key.id)}
					<button
						type="button"
						class="hit white"
						class:active={isKeyActive(key)}
						style={`width:${key.w}ch;height:calc(${key.h}em - 2px);`}
						onpointerdown={(e) => pointerDownOnKey(e, key)}
						onpointerup={(e) => pointerUpOnKey(e, key)}
						onpointercancel={(e) => pointerUpOnKey(e, key)}
						onpointerleave={(e) => pointerUpOnKey(e, key)}
						aria-label={`White key ${key.note}`}
					></button>
				{/each}
			</div>

			{#each blackKeys as key (key.id)}
				<button
					type="button"
					class="hit black"
					class:active={isKeyActive(key)}
					style={`left:${key.x}ch;top:${key.y}em;width:calc(${key.w}ch - 6px);height:calc(${key.h}em - 13px);`}
					onpointerdown={(e) => pointerDownOnKey(e, key)}
					onpointerup={(e) => pointerUpOnKey(e, key)}
					onpointercancel={(e) => pointerUpOnKey(e, key)}
					onpointerleave={(e) => pointerUpOnKey(e, key)}
					aria-label={`Black key ${key.note}`}
				></button>
			{/each}
		</div>
	</div>

	{#if !useMobileKb}
		<pre class="bindings">
			[W1] A–K naturals · [W2] Z–N naturals · [B] WE TYU · OP [] \\ · base oct {targetOctave}
		</pre>
	{/if}
</section>

<style>
	.keyboard-shell {
		--white-hit-offset-x: 6px;
		--white-hit-offset-y: -8px;
		--black-hit-offset-x: 3px;
		--black-hit-offset-y: 7px;
		background: transparent;
		color: var(--keyboard-fg, #000);
		border: 0;
		padding: 0.25rem 0;
		overflow-x: auto;
		-webkit-overflow-scrolling: touch;
		overscroll-behavior-x: contain;
		font-family: 'Courier New', Courier, monospace;
	}

	.keyboard-shell.using-mobile-art {
		overflow-x: hidden;
	}

	.stage {
		position: relative;
		width: calc(var(--stage-ch, 71) * 1ch);
		min-width: calc(var(--stage-ch, 71) * 1ch);
		box-sizing: content-box;
	}

	.stage.stage-mobile {
		max-width: 100%;
	}

	.ghost {
		position: relative;
		z-index: 1;
		margin: 0;
		font-family: inherit;
		font-variant-ligatures: none;
		line-height: 1;
		font-size: 1rem;
		white-space: pre;
	}

	.hit-layer {
		position: absolute;
		inset: 0;
		z-index: 3;
		font-family: inherit;
		font-size: 1rem;
		line-height: 1;
	}

	.fill-layer {
		position: absolute;
		inset: 0;
		z-index: 2;
		pointer-events: none;
		font-family: inherit;
		font-size: 1rem;
		line-height: 1;
	}

	.key-fill {
		position: absolute;
		z-index: 1;
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		white-space: pre;
		overflow: hidden;
		line-height: 1;
		color: var(--keyboard-fg, #000);
		opacity: 0;
		transition: opacity 60ms linear;
	}

	.key-fill.active {
		opacity: 1;
	}

	.white-hit-row {
		position: absolute;
		left: 0;
		top: 6em;
		display: flex;
		transform: translate(var(--white-hit-offset-x), var(--white-hit-offset-y));
	}

	.white-fill {
		z-index: 2;
		transform: translate(var(--white-hit-offset-x), var(--white-hit-offset-y));
	}

	.black-fill {
		z-index: 4;
		transform: translate(var(--black-hit-offset-x), var(--black-hit-offset-y));
	}

	.hit {
		position: absolute;
		box-sizing: border-box;
		border: 0;
		background: transparent;
		padding: 0;
		margin: 0;
		touch-action: none;
	}

	.white-hit-row .hit.white {
		position: relative;
		z-index: 3;
		flex: 0 0 auto;
	}

	.hit.active {
		background: transparent;
	}

	.hit.black {
		z-index: 5;
		transform: translate(var(--black-hit-offset-x), var(--black-hit-offset-y));
	}

	@media (max-width: 920px), (max-height: 520px) and (orientation: landscape) {
		.keyboard-shell {
			font-size: clamp(12px, 2.85vw, 17px);
		}
		.keyboard-shell.using-mobile-art .white-hit-row .hit.white {
			flex: 0 0 auto;
			min-height: 44px;
		}
		.keyboard-shell.using-mobile-art .hit.black {
			min-height: 42px;
			min-width: 28px;
		}
	}

	@media (pointer: coarse) and (min-width: 921px) {
		.keyboard-shell:not(.using-mobile-art) .white-hit-row .hit.white {
			flex: 0 0 auto;
			min-width: max(40px, 5ch);
			min-height: 46px;
		}
		.keyboard-shell:not(.using-mobile-art) .hit.black {
			min-height: 44px;
			min-width: 28px;
		}
	}

	.bindings {
		margin: 0.75rem 0 0;
		font-family: inherit;
		line-height: 1;
		font-size: 0.9rem;
	}
</style>
