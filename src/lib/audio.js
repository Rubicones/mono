import * as Tone from 'tone';
import { get, writable } from 'svelte/store';

const GRID_W = 32;
const GRID_H = 16;
const NOTES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

const emptyGrid = () => Array.from({ length: GRID_H }, () => Array.from({ length: GRID_W }, () => false));

export const audioReady = writable(false);
export const octaveShift = writable(0);
export const masterGain = writable(0.8);
export const muted = writable(false);
export const grid = writable(emptyGrid());
/** @type {import('svelte/store').Writable<string[]>} */
export const activeNotes = writable([]);
export const selectedOsc = writable(1);
export const oscillators = writable([{ id: 1, type: 'sine', gain: 0.45, detune: 0 }]);

class AudioEngine {
	constructor() {
		this.started = false;
		this.output = null;
		this.waveAnalyser = null;
		this.fftAnalyser = null;
		this.synth = null;
		this.customPartials = [1];
		this.voices = new Map();
	}

	async start() {
		if (this.started) return;
		await Tone.start();
		this.output = new Tone.Gain(get(masterGain)).toDestination();
		this.waveAnalyser = new Tone.Analyser('waveform', 512);
		this.fftAnalyser = new Tone.Analyser('fft', 128);
		this.synth = new Tone.PolySynth(Tone.Synth, {
			maxPolyphony: 12,
			oscillator: { type: 'sine' },
			envelope: { attack: 0.01, decay: 0.1, sustain: 0.8, release: 0.25 }
		});
		this.synth.connect(this.output);
		this.output.connect(this.waveAnalyser);
		this.output.connect(this.fftAnalyser);
		this.applyMute(get(muted));
		this.started = true;
		audioReady.set(true);
	}

	dispose() {
		this.releaseAll();
		this.output?.dispose();
		this.waveAnalyser?.dispose();
		this.fftAnalyser?.dispose();
		this.synth?.dispose();
		this.started = false;
	}

	setMaster(value) {
		if (!this.output || get(muted)) return;
		this.output.gain.rampTo(value, 0.02);
	}

	applyMute(value) {
		if (!this.output) return;
		this.output.gain.rampTo(value ? 0 : get(masterGain), 0.02);
	}

	setCustomFromGrid(nextGrid) {
		const partials = Array.from({ length: GRID_W }, () => 0);
		for (let x = 0; x < GRID_W; x += 1) {
			let sum = 0;
			for (let y = 0; y < GRID_H; y += 1) {
				if (nextGrid[y][x]) sum += 1 - y / (GRID_H - 1);
			}
			partials[x] = Number((sum / GRID_H).toFixed(4));
		}
		if (partials.every((v) => v === 0)) partials[0] = 1;
		this.customPartials = partials.map((v, i) => (i === 0 ? Math.max(0.2, v) : Math.max(0, v)));
		for (const layers of this.voices.values()) {
			for (const layer of layers) {
				if (layer.meta.type === 'custom') layer.osc.partials = this.customPartials;
			}
		}
	}

	attack(note) {
		if (!this.started || !this.synth) return;
		this.synth.triggerAttack(note);
	}

	release(note) {
		if (!this.synth) return;
		this.synth.triggerRelease(note);
	}

	releaseAll() {
		if (!this.synth) return;
		this.synth.releaseAll();
	}

	getWave() {
		return this.waveAnalyser ? this.waveAnalyser.getValue() : new Float32Array(0);
	}

	getFFT() {
		return this.fftAnalyser ? this.fftAnalyser.getValue() : new Float32Array(0);
	}
}

export const engine = new AudioEngine();

export function addOsc() {
	oscillators.update((list) => {
		const id = list.length ? Math.max(...list.map((o) => o.id)) + 1 : 1;
		return [...list, { id, type: 'sine', gain: 0.35, detune: 0 }];
	});
}

export function removeOsc(id) {
	oscillators.update((list) => {
		if (list.length === 1) return list;
		const next = list.filter((o) => o.id !== id);
		if (!next.some((o) => o.id === get(selectedOsc))) selectedOsc.set(next[0].id);
		return next;
	});
}

export function patchOsc(id, patch) {
	oscillators.update((list) => list.map((o) => (o.id === id ? { ...o, ...patch } : o)));
}

export function setPoint(x, y, value) {
	grid.update((g) => {
		const next = g.map((row) => [...row]);
		next[y][x] = value;
		return next;
	});
}

export function clearPoints() {
	grid.set(emptyGrid());
}

export function noteByIndex(index) {
	const octave = 4 + get(octaveShift);
	const wrapped = ((index % NOTES.length) + NOTES.length) % NOTES.length;
	return `${NOTES[wrapped]}${octave}`;
}
