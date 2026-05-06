import * as Tone from 'tone';
import { get, writable } from 'svelte/store';

export const waveStore = writable(Array.from({ length: 32 }, (_, i) => Math.sin((i / 31) * Math.PI * 2)));

export class WaveEngine {
	constructor() {
		this.started = false;
		this.output = null;
		this.synth = null;
		this.waveAnalyser = null;
		this.fftAnalyser = null;
		this.unsubscribe = null;
	}

	async start() {
		if (this.started) return;
		await Tone.start();

		this.output = new Tone.Gain(0.8).toDestination();
		this.synth = new Tone.PolySynth(Tone.Synth, {
			maxPolyphony: 12,
			envelope: { attack: 0.01, decay: 0.06, sustain: 0.85, release: 0.2 },
			oscillator: { type: 'custom', partials: [1] }
		});
		this.synth.connect(this.output);

		this.waveAnalyser = new Tone.Analyser('waveform', 512);
		this.fftAnalyser = new Tone.Analyser('fft', 128);
		this.output.connect(this.waveAnalyser);
		this.output.connect(this.fftAnalyser);

		this.updateOscillator(get(waveStore));
		this.unsubscribe = waveStore.subscribe((wave) => this.updateOscillator(wave));
		this.started = true;
	}

	dispose() {
		this.unsubscribe?.();
		this.synth?.releaseAll();
		this.synth?.dispose();
		this.waveAnalyser?.dispose();
		this.fftAnalyser?.dispose();
		this.output?.dispose();
		this.started = false;
	}

	setVolume(value) {
		this.output?.gain.rampTo(value, 0.02);
	}

	setMute(isMuted) {
		this.output?.gain.rampTo(isMuted ? 0 : 0.8, 0.02);
	}

	updateOscillator(wave) {
		if (!this.synth || !wave?.length) return;

		const harmonics = wave.length;
		const partials = Array.from({ length: harmonics }, () => 0);
		for (let k = 1; k <= harmonics; k += 1) {
			let re = 0;
			let im = 0;
			for (let n = 0; n < harmonics; n += 1) {
				const phase = (2 * Math.PI * k * n) / harmonics;
				re += wave[n] * Math.cos(phase);
				im -= wave[n] * Math.sin(phase);
			}
			partials[k - 1] = Math.max(0, Math.sqrt(re * re + im * im) / harmonics);
		}

		if (partials.every((p) => p === 0)) partials[0] = 1;
		this.synth.set({ oscillator: { type: 'custom', partials } });
	}

	noteOn(note) {
		this.synth?.triggerAttack(note);
	}

	noteOff(note) {
		this.synth?.triggerRelease(note);
	}

	getWaveform() {
		if (!this.waveAnalyser) return new Float32Array(0);
		return /** @type {Float32Array} */ (this.waveAnalyser.getValue());
	}

	getSpectrum() {
		if (!this.fftAnalyser) return new Float32Array(0);
		return /** @type {Float32Array} */ (this.fftAnalyser.getValue());
	}
}
