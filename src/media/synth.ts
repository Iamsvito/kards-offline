import { STEPS_PER_BAR, type Song, type ScaleId, type SynthSound, type SynthLayer } from './types';

/**
 * 把音效和譜變成 Web Audio 節點。只需要傳入 context、輸出和時間，
 * 所以即時播放和離線算圖（測試）用的是同一套程式。
 */
const STEPS: Record<ScaleId, number[]> = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], penta: [0, 2, 4, 7, 9], march: [0, 2, 3, 5, 7, 9, 10] };
export const degreeToMidi = (root: number, scale: ScaleId, d: number): number => { const s = STEPS[scale]; return root + 12 * Math.floor(d / s.length) + (s[d % s.length] as number); };
export const midiToHz = (m: number): number => 440 * 2 ** ((m - 69) / 12);

const noiseCache = new WeakMap<BaseAudioContext, AudioBuffer>();
function noise(ctx: BaseAudioContext): AudioBuffer {
  let b = noiseCache.get(ctx);
  if (!b) {
    b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    noiseCache.set(ctx, b);
  }
  return b;
}
export function playLayer(ctx: BaseAudioContext, out: AudioNode, l: SynthLayer, t0: number): AudioScheduledSourceNode {
  const t = t0 + l.at, end = t + l.dur, g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, l.vol), t + Math.min(0.008, l.dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, end);
  g.connect(out);
  if (l.wave === 'noise') {
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise(ctx); s.loop = true; f.type = 'lowpass';
    f.frequency.setValueAtTime(l.from, t); f.frequency.exponentialRampToValueAtTime(l.to, end);
    s.connect(f).connect(g); s.start(t, Math.random()); s.stop(end);
    return s;
  }
  const o = ctx.createOscillator();
  o.type = l.wave; o.frequency.setValueAtTime(l.from, t); o.frequency.exponentialRampToValueAtTime(l.to, end);
  o.connect(g); o.start(t); o.stop(end);
  return o;
}
export const playSynth = (ctx: BaseAudioContext, out: AudioNode, s: SynthSound, t: number): AudioScheduledSourceNode[] => s.layers.map((l) => playLayer(ctx, out, l, t));
export const synthLength = (s: SynthSound): number => Math.max(...s.layers.map((l) => l.at + l.dur));

const DRUMS: SynthLayer[][] = [
  [{ wave: 'sine', from: 140, to: 42, at: 0, dur: 0.26, vol: 0.75 }],
  [{ wave: 'noise', from: 5200, to: 1600, at: 0, dur: 0.13, vol: 0.3 }, { wave: 'triangle', from: 210, to: 130, at: 0, dur: 0.08, vol: 0.18 }],
  [0, 0.045, 0.09].map((at) => ({ wave: 'noise', from: 4200, to: 2000, at, dur: 0.05, vol: 0.18 })),
  [{ wave: 'noise', from: 11000, to: 7000, at: 0, dur: 0.7, vol: 0.16 }],
];
export const stepSeconds = (s: Song): number => 60 / s.bpm / (STEPS_PER_BAR / 4);
export const songSteps = (s: Song): number => s.bars * STEPS_PER_BAR;
const LEAD_VOL = { sine: 0.24, triangle: 0.26, square: 0.09, sawtooth: 0.09 };
/** 排定譜裡的一格 */
export function playStep(ctx: BaseAudioContext, out: AudioNode, s: Song, step: number, t: number): void {
  const len = stepSeconds(s), each = (mask: number, fn: (row: number) => void): void => { for (let r = 0; mask >> r; r++) if ((mask >> r) & 1) fn(r); };
  each(s.lead[step] ?? 0, (r) => { const f = midiToHz(degreeToMidi(s.root, s.scale, r)); playLayer(ctx, out, { wave: s.leadWave, from: f, to: f, at: 0, dur: Math.min(2, len * 2.6), vol: LEAD_VOL[s.leadWave] }, t); });
  each(s.bass[step] ?? 0, (r) => { const f = midiToHz(degreeToMidi(s.root - 24, s.scale, r)); playLayer(ctx, out, { wave: 'triangle', from: f, to: f, at: 0, dur: Math.min(2, len * 3.2), vol: 0.4 }, t); });
  each(s.drums[step] ?? 0, (r) => { for (const l of DRUMS[r] ?? []) playLayer(ctx, out, l, t); });
}
