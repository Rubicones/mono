<script lang="ts">
	type KeyKind = 'white' | 'black';

	let {
		note,
		label,
		ascii,
		pressed = false,
		kind = 'white',
		left = '',
		onPress,
		onRelease
	}: {
		note: string;
		label: string;
		ascii: string;
		pressed?: boolean;
		kind?: KeyKind;
		left?: string;
		onPress: (note: string) => void;
		onRelease: (note: string) => void;
	} = $props();
</script>

<button
	class="piano-key {kind} {pressed ? 'pressed' : ''}"
	style:left={left}
	aria-label={`${label} (${note})`}
	onmousedown={() => onPress(note)}
	onmouseup={() => onRelease(note)}
	onmouseleave={() => onRelease(note)}
	ontouchstart={() => onPress(note)}
	ontouchend={() => onRelease(note)}
>
	<pre>{ascii}</pre>
</button>

<style>
	.piano-key {
		border: 0;
		background: transparent;
		color: #fff;
		padding: 0;
		margin: 0;
		cursor: pointer;
		font: inherit;
		text-align: left;
	}

	.piano-key pre {
		margin: 0;
		font-family: 'JetBrains Mono', 'Courier New', Courier, monospace;
		line-height: 1;
		font-size: 1rem;
		user-select: none;
		white-space: pre;
	}

	.black {
		position: absolute;
		top: 0;
		z-index: 3;
		background: #121212;
	}

	.white {
		position: relative;
		z-index: 1;
	}

	.pressed {
		color: #00ff00;
		text-shadow: 0 0 6px rgb(0 255 0 / 80%);
	}
</style>
