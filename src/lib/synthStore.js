/**
 * Public entry for oscillator / modulation / FX state.
 *
 * Implemented in `audioEngine.js`. Default boot is intentionally “clean”:
 * FX toggles OFF, wet/send at 0, bit-crusher bypassed via dry crossfade,
 * LFO target `none`, depth `0`.
 */
export * from './audioEngine.js';
