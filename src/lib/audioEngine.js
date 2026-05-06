// @ts-check
import * as Tone from 'tone';
import { Recorder } from 'tone';
import { get, writable } from 'svelte/store';

const WAVE_LEN = 32;
const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/** @typedef {'sine'|'square'|'sawtooth'|'triangle'|'custom'} OscType */
/**
 * @typedef {{
 *   id:number,
 *   type:OscType,
 *   gain:number,
 *   detune:number,
 *   wave:number[],
 *   attack:number,
 *   decay:number,
 *   sustain:number,
 *   release:number
 * }} OscModel
 */
/** @typedef {{slotId:number,synth:Tone.PolySynth<Tone.Synth>,gainNode:Tone.Gain}} Layer */

const sineWave = () => Array.from({ length: WAVE_LEN }, (_, i) => Math.sin((i / (WAVE_LEN - 1)) * Math.PI * 2));

/** Perceputal gain trim per basic waveform vs sine (post-mix, before layer gain). */
const OSC_SHAPE_TRIM = Object.freeze({
	sine: 1,
	triangle: 0.88,
	square: 0.38,
	sawtooth: 0.42,
	custom: 1
});

/** Remove DC offset from drawn table before FFT → partials (avoids spurious octave / timbre skew). */
function centerWave_DC(wave) {
	const len = wave.length;
	if (!len) return wave;
	let sum = 0;
	for (let i = 0; i < len; i += 1) sum += wave[i];
	const m = sum / len;
	if (Math.abs(m) < 1e-8) return wave;
	return wave.map((v) => v - m);
}

function rmsOfSamples(samples) {
	if (!samples.length) return 0;
	let acc = 0;
	for (const v of samples) acc += v * v;
	return Math.sqrt(acc / samples.length);
}

/** @param {OscModel[]} stack */
const nextId = (stack) => (stack.length ? Math.max(...stack.map((o) => o.id)) + 1 : 1);

/** @param {OscType} [type='sine'] @returns {OscModel} */
function makeOsc(type = 'sine') {
	return {
		id: Date.now() + Math.floor(Math.random() * 10000),
		type,
		gain: 0.4,
		detune: 0,
		wave: sineWave(),
		attack: 0.02,
		decay: 0.2,
		sustain: 0.7,
		release: 0.25
	};
}

export const audioReady = writable(false);
export const masterGain = writable(0.8);
export const muted = writable(false);
/** Global octave offset added to keyboard note octaves (default 0 → base keys C4…). */
export const octaveShift = writable(0);
export const baseOctave = writable(4);
export const activeNotes = writable(/** @type {string[]} */ ([]));
export const oscillators = writable(/** @type {OscModel[]} */ ([makeOsc('sine')]));
export const editingOscId = writable(get(oscillators)[0].id);

/** Per-FX bypass (startup: all off → totally dry tone). */
export const fxBitOn = writable(false);
export const fxDlyOn = writable(false);
export const fxRvbOn = writable(false);

/** FX rack intensities — applied only when matching `fx*On` is true. Clean boot: zeros. */
export const fxBitDepth = writable(4);
/** Delay tap time in ms (DLY on). Wet/feedback scale with position in [min, max] (matches legacy 0.02s–0.37s sweep). */
export const FX_DELAY_MS_MIN = 20;
export const FX_DELAY_MS_MAX = 370;
/** Default = min → wet/feedback 0 until the user raises time. */
export const fxDelayTimeMs = writable(20);
export const fxReverbRoom = writable(0);

/** @typedef {'none'|'volume'|'detune'|'filter'} LfoTarget */
/** LFO (default inactive: target none, depth 0). */
export const lfoTarget = writable(/** @type {LfoTarget} */ ('none'));
export const lfoRateHz = writable(5);
export const lfoDepth = writable(0);

class PolyEngine {
	constructor() {
		this.started = false;
		this.fxMixer = null;
		this.busFilter = null;
		this.bitBypass = null;
		this.bitcrusher = null;
		this.delayFx = null;
		this.reverb = null;
		this.master = null;
		/** @type {import('tone').Recorder | null} */
		this.sessionRecorder = null;
		this.limiter = null;
		this.waveAnalyser = null;
		this.fftAnalyser = null;
		this.lfo = null;
		/** Outputs / params currently driven by {@link Tone.LFO} (for selective disconnect only). */
		/** @type {import('tone').Param[] | Array<unknown>} */
		this._lfoEnds = [];
		/** @type {Layer[]} */
		this.layers = [];
		/** @type {Set<string>} */
		this.activeNotes = new Set();
	}

	async start() {
		if (this.started) return;
		await Tone.start();

		this.fxMixer = new Tone.Gain(1);
		this.busFilter = new Tone.Filter(18000, 'lowpass');
		this.bitBypass = new Tone.CrossFade(0);
		this.bitcrusher = new Tone.BitCrusher({
			bits: Math.max(1, Math.min(8, get(fxBitDepth)))
		});
		this.delayFx = new Tone.FeedbackDelay({
			delayTime: 0.12,
			feedback: 0,
			wet: 0
		});
		this.reverb = new Tone.Reverb({ decay: 0.8, wet: 0 });
		await this.reverb.generate();

		this.master = new Tone.Gain(get(masterGain));
		this.limiter = new Tone.Limiter(-1);

		this.fxMixer.connect(this.busFilter);
		this.busFilter.connect(this.bitBypass.a);
		this.busFilter.connect(this.bitcrusher);
		this.bitcrusher.connect(this.bitBypass.b);
		this.bitBypass.connect(this.delayFx);
		this.delayFx.connect(this.reverb);
		this.reverb.connect(this.master);
		this.master.connect(this.limiter);

		if (Recorder.supported) {
			try {
				this.sessionRecorder = new Recorder();
				this.limiter.connect(this.sessionRecorder);
			} catch {
				this.sessionRecorder = null;
			}
		}
		this.limiter.toDestination();

		this.waveAnalyser = new Tone.Analyser('waveform', 512);
		this.fftAnalyser = new Tone.Analyser('fft', 128);
		this.limiter.connect(this.waveAnalyser);
		this.limiter.connect(this.fftAnalyser);

		this.lfo = new Tone.LFO({
			type: 'sine',
			frequency: Math.max(0.1, Math.min(20, get(lfoRateHz))),
			min: 0,
			max: 0,
			amplitude: 0
		});
		this.lfo.phase = 90;
		this.lfo.start();

		this.applyMute(get(muted));
		this.applyFxParams();

		this.started = true;
		this.refreshActiveVoices();
		this.applyLfoParams();

		audioReady.set(true);
	}

	applyFxParams() {
		if (!this.bitcrusher || !this.delayFx || !this.reverb || !this.bitBypass) return;
		const bits = Math.max(1, Math.min(8, get(fxBitDepth)));
		this.bitcrusher.bits.value = bits;

		const bitMix = get(fxBitOn) ? 1 : 0;
		try {
			this.bitBypass.fade.rampTo(bitMix, 0.03);
		} catch {
			this.bitBypass.fade.value = bitMix;
		}

		if (get(fxDlyOn)) {
			const ms = Math.max(FX_DELAY_MS_MIN, Math.min(FX_DELAY_MS_MAX, get(fxDelayTimeMs)));
			const d =
				(ms - FX_DELAY_MS_MIN) / Math.max(1e-6, FX_DELAY_MS_MAX - FX_DELAY_MS_MIN);
			this.delayFx.feedback.value = d * 0.88;
			this.delayFx.wet.value = d;
			this.delayFx.delayTime.value = ms / 1000;
		} else {
			this.delayFx.feedback.value = 0;
			this.delayFx.wet.value = 0;
		}

		const r = get(fxRvbOn) ? Math.max(0, Math.min(1, get(fxReverbRoom))) : 0;
		this.reverb.decay = Math.max(0.2, 0.8 + r * 5);
		this.reverb.wet.value = r * 0.55;
	}

	/** Disconnect LFO only from previously hooked params (avoid nuking Tone's internal chain). */
	clearLfoHooks() {
		if (!this.lfo || !this._lfoEnds?.length) {
			this._lfoEnds = [];
			return;
		}
		for (const end of [...this._lfoEnds]) {
			try {
				this.lfo.disconnect(/** @type {any} */ (end));
			} catch {
				//
			}
		}
		this._lfoEnds = [];
	}

	_hookLFO(dst) {
		if (!dst || !this.lfo) return;
		try {
			this.lfo.connect(/** @type {any} */ (dst));
			this._lfoEnds.push(dst);
		} catch {
			//
		}
	}

	/** Rewire LFO ↔ params (call after layer count / target / depth changes). */
	applyLfoParams() {
		if (!this.lfo) return;
		const target = get(lfoTarget);
		const depth = Math.max(0, Math.min(1, get(lfoDepth)));
		const rate = Math.max(0.1, Math.min(20, get(lfoRateHz)));

		this.clearLfoHooks();

		try {
			this.lfo.frequency.rampTo(rate, 0.05);
		} catch {
			this.lfo.frequency.value = rate;
		}

		/** Bypass: no modulation, LFO stopped to save DSP & avoid stale param connections. */
		if (target === 'none' || depth < 1e-5) {
			this.lfo.min = 0;
			this.lfo.max = 0;
			try {
				this.lfo.amplitude.rampTo(0, 0.05);
			} catch {
				this.lfo.amplitude.value = 0;
			}
			if (this.lfo.state === 'started') {
				try {
					this.lfo.stop();
				} catch {
					//
				}
			}
			return;
		}

		if (this.lfo.state !== 'started') {
			try {
				this.lfo.start();
			} catch {
				//
			}
		}

		try {
			this.lfo.amplitude.rampTo(1, 0.06);
		} catch {
			this.lfo.amplitude.value = 1;
		}

		const d = Math.max(depth, 0.001);
		this.lfo.phase = 90;

		switch (target) {
			case 'volume':
				for (const layer of this.layers) {
					this._hookLFO(layer.gainNode.gain);
				}
				this.lfo.min = -0.12 * d;
				this.lfo.max = 0.12 * d;
				break;
			case 'detune':
				/* PolySynth only uses _dummyVoice for set/get — audible notes use pooled voices in _voices.
				 * Modulating dummy detune does nothing; fan the LFO to every allocated Synth voice. */
				for (const layer of this.layers) {
					const poly = /** @type {any} */ (layer.synth);
					if (Array.isArray(poly._voices)) {
						for (const voice of poly._voices) {
							if (voice?.detune) this._hookLFO(voice.detune);
						}
					}
				}
				this.lfo.min = -55 * d;
				this.lfo.max = 55 * d;
				break;
			case 'filter':
				if (this.busFilter) {
					this._hookLFO(this.busFilter.frequency);
					const c =
						typeof this.busFilter.frequency.value === 'number'
							? this.busFilter.frequency.value
							: 5200;
					const spread = d * 6500;
					this.lfo.min = Math.max(180, c - spread);
					this.lfo.max = Math.min(14000, c + spread);
				}
				break;
			default:
				break;
		}
	}

	dispose() {
		this.releaseAll();
		this.clearLfoHooks();
		for (const layer of this.layers) {
			layer.synth.releaseAll();
			layer.synth.dispose();
			layer.gainNode.dispose();
		}
		this.layers = [];
		this.lfo?.stop();
		this.lfo?.dispose();
		this.bitcrusher?.dispose();
		this.bitBypass?.dispose();
		this.busFilter?.dispose();
		this.delayFx?.dispose();
		this.reverb?.dispose();
		this.fxMixer?.dispose();
		this.sessionRecorder?.dispose();
		this.sessionRecorder = null;
		this.master?.dispose();
		this.limiter?.dispose();
		this.waveAnalyser?.dispose();
		this.fftAnalyser?.dispose();
		this.lfo = null;
		this.bitcrusher = null;
		this.bitBypass = null;
		this.busFilter = null;
		this.delayFx = null;
		this.reverb = null;
		this.fxMixer = null;
		this.master = null;
		this.limiter = null;
		this.waveAnalyser = null;
		this.fftAnalyser = null;
		this.started = false;
	}

	effectiveMasterGain() {
		const layerCount = Math.max(1, this.layers.length);
		return get(masterGain) * (1 / layerCount);
	}

	/** @param {number} v */
	setMaster(v) {
		if (!this.master || get(muted)) return;
		const layerCount = Math.max(1, this.layers.length);
		this.master.gain.rampTo(v * (1 / layerCount), 0.02);
		Tone.Destination.volume.rampTo(Tone.gainToDb(Math.max(0.0001, v)), 0.02);
	}

	/** @param {boolean} flag */
	applyMute(flag) {
		if (!this.master) return;
		this.master.gain.rampTo(flag ? 0 : this.effectiveMasterGain(), 0.02);
		Tone.Destination.volume.rampTo(flag ? -120 : Tone.gainToDb(Math.max(0.0001, get(masterGain))), 0.02);
	}

	/** @param {number[]} wave */
	periodicPartials(wave) {
		const len = wave.length;
		/** @type {number[]} */
		const partials = Array.from({ length: len }, () => 0);
		for (let k = 1; k <= len; k += 1) {
			let re = 0;
			let im = 0;
			for (let n = 0; n < len; n += 1) {
				const phase = (2 * Math.PI * k * n) / len;
				re += wave[n] * Math.cos(phase);
				im -= wave[n] * Math.sin(phase);
			}
			const mag = Math.sqrt(re * re + im * im) / len;
			partials[k - 1] = Number.isFinite(mag) ? Math.max(0, mag) : 0;
		}
		if (partials.every((p) => p === 0)) {
			return [1, ...partials.slice(1)];
		}
		let peak = 0;
		for (const p of partials) peak = Math.max(peak, p);
		const ref = peak > 1e-8 ? peak : 1;
		const norm = partials.map((p) =>
			Math.min(512, Number.isFinite(p) ? (p / ref) * 0.75 : 0)
		);
		if (!(norm[0] > 0.02)) norm[0] = 0.08;
		return norm;
	}

	syncLayers() {
		if (!this.fxMixer || !this.started) return;
		const defs = get(oscillators);
		const prevLen = this.layers.length;
		while (this.layers.length < defs.length) {
			const gainNode = new Tone.Gain(0);
			gainNode.connect(this.fxMixer);
			const synth = new Tone.PolySynth(Tone.Synth, {
				oscillator: { type: 'sine' },
				envelope: { attack: 0.02, decay: 0.2, sustain: 0.7, release: 0.25 }
			});
			synth.connect(gainNode);
			this.layers.push({ slotId: -1, synth, gainNode });
		}
		while (this.layers.length > defs.length) {
			const layer = this.layers.pop();
			if (!layer) break;
			layer.synth.releaseAll();
			layer.synth.dispose();
			layer.gainNode.dispose();
		}
		for (let i = 0; i < defs.length; i += 1) {
			const def = defs[i];
			const layer = this.layers[i];
			layer.slotId = def.id;
			let shapeTrim = OSC_SHAPE_TRIM[def.type] ?? 1;
			if (def.type === 'custom') {
				const centered = centerWave_DC(def.wave);
				const partials = this.periodicPartials(centered);
				try {
					layer.synth.set({
						oscillator: { type: 'custom', partials }
					});
				} catch {
					layer.synth.set({ oscillator: { type: 'sine' } });
					shapeTrim = OSC_SHAPE_TRIM.sine;
				}
				const r = rmsOfSamples(centered);
				if (r > 1e-6) shapeTrim *= Math.min(1.2, 0.45 / r);
			} else {
				layer.synth.set({
					oscillator: { type: def.type }
				});
			}
			layer.synth.set({
				detune: def.detune,
				envelope: {
					attack: def.attack ?? 0.02,
					decay: def.decay ?? 0.2,
					sustain: def.sustain ?? 0.7,
					release: def.release ?? 0.25
				}
			});
			const detuneSignal = /** @type {{ rampTo?: (v:number,t:number)=>void } | undefined} */ ((/** @type {any} */ (layer.synth)).detune);
			if (detuneSignal?.rampTo) {
				detuneSignal.rampTo(def.detune, 0.02);
			}
			const outGain = def.gain * shapeTrim;
			layer.gainNode.gain.value = outGain;
			layer.gainNode.gain.rampTo(outGain, 0.02);
		}
		if (!get(muted) && this.master) {
			this.master.gain.rampTo(this.effectiveMasterGain(), 0.02);
		}

		if (this.layers.length > prevLen && this.activeNotes.size > 0) {
			for (let i = prevLen; i < this.layers.length; i += 1) {
				for (const note of this.activeNotes) {
					this.layers[i].synth.triggerAttack(note);
				}
			}
		}

		this.applyLfoParams();
	}

	refreshActiveVoices() {
		this.syncLayers();
	}

	/** @param {string} note */
	async attack(note) {
		await Tone.start();
		if (!this.started || !this.master) {
			await this.start();
		}
		if (!this.started || !this.master) return;
		this.syncLayers();
		this.activeNotes.add(note);
		for (const layer of this.layers) {
			layer.synth.triggerAttack(note);
		}
		/* New PolySynth voices are allocated inside triggerAttack; re-hook detune LFO to them. */
		if (get(lfoTarget) === 'detune' && get(lfoDepth) > 1e-5) {
			this.applyLfoParams();
		}
	}

	/** @param {string} note */
	release(note) {
		this.activeNotes.delete(note);
		for (const layer of this.layers) {
			layer.synth.triggerRelease(note);
		}
	}

	releaseAll() {
		this.activeNotes.clear();
		for (const layer of this.layers) {
			layer.synth.releaseAll();
		}
	}

	getWave() {
		if (!this.waveAnalyser) return new Float32Array(0);
		const value = /** @type {Float32Array} */ (this.waveAnalyser.getValue());
		return Float32Array.from(value);
	}

	getFFT() {
		if (!this.fftAnalyser) return new Float32Array(0);
		const value = /** @type {Float32Array} */ (this.fftAnalyser.getValue());
		return Float32Array.from(value);
	}

	/** MediaRecorder path available (after {@link #start}, node may exist). */
	canRecord() {
		return Boolean(this.sessionRecorder);
	}

	async startRecording() {
		await Tone.start();
		if (!this.started || !this.master) {
			await this.start();
		}
		if (!this.sessionRecorder) return;
		if (this.sessionRecorder.state === 'started') return;
		await this.sessionRecorder.start();
	}

	/** @returns {Promise<Blob | null>} */
	async stopRecording() {
		if (!this.sessionRecorder || this.sessionRecorder.state !== 'started') return null;
		return this.sessionRecorder.stop();
	}
}

export const engine = new PolyEngine();

/** Browser exposes MediaRecorder (required for session capture). */
export const sessionRecorderSupported = Recorder.supported;

oscillators.subscribe(() => {
	engine.refreshActiveVoices();
});

fxBitDepth.subscribe(() => {
	engine.applyFxParams();
});
fxDelayTimeMs.subscribe(() => {
	engine.applyFxParams();
});
fxReverbRoom.subscribe(() => {
	engine.applyFxParams();
});

for (const s of [fxBitOn, fxDlyOn, fxRvbOn]) {
	s.subscribe(() => {
		engine.applyFxParams();
	});
}

for (const s of [lfoTarget, lfoRateHz, lfoDepth]) {
	s.subscribe(() => {
		engine.applyLfoParams();
	});
}

export function addOscillator() {
	oscillators.update((stack) => [...stack, { ...makeOsc('sine'), id: nextId(stack) }]);
}

/** @param {number} id */
export function removeOscillator(id) {
	oscillators.update((stack) => {
		if (stack.length === 1) return stack;
		const next = stack.filter((o) => o.id !== id);
		if (!next.some((o) => o.id === get(editingOscId))) editingOscId.set(next[0].id);
		return next;
	});
}

/** @param {number} id @param {Partial<OscModel>} patch */
export function patchOscillator(id, patch) {
	oscillators.update((stack) => stack.map((o) => (o.id === id ? { ...o, ...patch } : o)));
}

/** @param {number} id @param {number[]} nextWave */
export function setOscWave(id, nextWave) {
	oscillators.update((stack) => stack.map((o) => (o.id === id ? { ...o, wave: [...nextWave] } : o)));
}

/** @param {number} index */
export function noteAt(index) {
	const octave = get(baseOctave) + get(octaveShift);
	const wrapped = ((index % NOTE_NAMES.length) + NOTE_NAMES.length) % NOTE_NAMES.length;
	return `${NOTE_NAMES[wrapped]}${octave}`;
}
