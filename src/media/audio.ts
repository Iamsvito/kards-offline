import { playStep, playSynth, songSteps, stepSeconds } from './synth';
import type { Music, SampleSound, Song, Sound } from './types';

/** 聲音輸出：音樂和音效各有一條音量，最後經過壓縮器，疊很多聲音也不會爆音。 */
interface Rig { ctx: AudioContext; music: GainNode; sfx: GainNode }
let rig: Rig | null = null;
let volumes = { music: 0.4, sfx: 0.8 };
let unlocked = false;

function getRig(): Rig | null {
  if (rig) return rig;
  if (typeof AudioContext === 'undefined') return null;
  const ctx = new AudioContext(), music = ctx.createGain(), sfx = ctx.createGain(), limit = ctx.createDynamicsCompressor();
  music.gain.value = volumes.music; sfx.gain.value = volumes.sfx;
  music.connect(limit); sfx.connect(limit); limit.connect(ctx.destination);
  rig = { ctx, music, sfx };
  return rig;
}
export const audioContext = (): AudioContext | null => getRig()?.ctx ?? null;
/** 0 到 1；0 就是關掉 */
export function setVolumes(music: number, sfx: number): void {
  volumes = { music, sfx };
  if (!rig) return;
  rig.music.gain.setTargetAtTime(music, rig.ctx.currentTime, 0.03); rig.sfx.gain.setTargetAtTime(sfx, rig.ctx.currentTime, 0.03);
}
/** 瀏覽器規定要先有點擊才能出聲，所以在第一次點擊時啟動 */
export function initAudio(): () => void {
  const wake = (): void => { unlocked = true; const r = getRig(); if (r && r.ctx.state !== 'running' && !document.hidden) void r.ctx.resume(); if (pending) { const p = pending; pending = null; startMusic(p); } };
  const hide = (): void => { if (!rig || !unlocked) return; if (document.hidden) { void rig.ctx.suspend(); fileEl?.pause(); } else { void rig.ctx.resume(); if (fileEl) void fileEl.play().catch(() => undefined); } };
  addEventListener('pointerdown', wake, true); addEventListener('keydown', wake, true); document.addEventListener('visibilitychange', hide);
  return () => { removeEventListener('pointerdown', wake, true); removeEventListener('keydown', wake, true); document.removeEventListener('visibilitychange', hide); };
}

/* ---------- 音效 ---------- */
const decoded = new WeakMap<ArrayBuffer, Promise<AudioBuffer>>();
/** 解碼會把原本的 buffer 收走，所以先複製一份 */
export function decode(data: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = audioContext();
  if (!ctx) return Promise.reject(new Error('這個瀏覽器不能播放聲音'));
  let p = decoded.get(data);
  if (!p) { p = ctx.decodeAudioData(data.slice(0)); decoded.set(data, p); p.catch(() => decoded.delete(data)); }
  return p;
}
async function playSample(r: Rig, s: SampleSound, delay: number): Promise<AudioScheduledSourceNode[]> {
  const buf = await decode(s.data), src = r.ctx.createBufferSource(), g = r.ctx.createGain();
  const start = Math.min(s.start, buf.duration), end = s.end > start ? Math.min(s.end, buf.duration) : buf.duration;
  src.buffer = buf; src.playbackRate.value = s.rate; g.gain.value = s.vol;
  src.connect(g).connect(r.sfx); src.start(r.ctx.currentTime + delay, start, Math.max(0.01, end - start));
  return [src];
}
/** 播一個音效，回傳停止的方法 */
export function playSound(s: Sound, delay = 0): () => void {
  const r = volumes.sfx > 0 && unlocked ? getRig() : null;
  if (!r) return () => undefined;
  let stopped = false, live: AudioScheduledSourceNode[] = [];
  const stop = (): void => { stopped = true; for (const n of live) try { n.stop(); } catch { /* 已經停了 */ } };
  if (s.kind === 'synth') live = playSynth(r.ctx, r.sfx, s, r.ctx.currentTime + 0.01 + delay);
  else void playSample(r, s, delay).then((n) => { live = n; if (stopped) stop(); }).catch(() => undefined);
  return stop;
}

/* ---------- 音樂 ---------- */
let current: Music | null = null, pending: Music | null = null, stopSong: (() => void) | null = null;
let fileEl: HTMLAudioElement | null = null, fileUrl = '';
const stepListeners = new Set<(step: number) => void>();
/** 編曲畫面用：目前播到第幾格 */
export function onStep(fn: (step: number) => void): () => void { stepListeners.add(fn); return () => { stepListeners.delete(fn); }; }

function runSong(r: Rig, get: () => Song): () => void {
  const bus = r.ctx.createGain(); bus.connect(r.music);
  let step = 0, next = r.ctx.currentTime + 0.06;
  // 每 60 毫秒把接下來 0.25 秒的音排進去，畫面忙的時候節奏也不會亂
  const tick = (): void => {
    if (r.ctx.state !== 'running') return;
    if (next < r.ctx.currentTime) next = r.ctx.currentTime + 0.03;
    while (next < r.ctx.currentTime + 0.25) {
      const s = get(), at = step % songSteps(s);
      playStep(r.ctx, bus, s, at, next);
      if (stepListeners.size) { const wait = (next - r.ctx.currentTime) * 1000; setTimeout(() => { for (const fn of stepListeners) fn(at); }, wait); }
      next += stepSeconds(s); step = at + 1;
    }
  };
  const id = setInterval(tick, 60); tick();
  return () => { clearInterval(id); bus.gain.setTargetAtTime(0, r.ctx.currentTime, 0.04); setTimeout(() => bus.disconnect(), 300); };
}
function startMusic(m: Music): void {
  const r = getRig();
  if (!r) return;
  if (m.kind === 'song') { stopSong = runSong(r, () => (current?.kind === 'song' ? current : m)); return; }
  fileUrl = URL.createObjectURL(new Blob([m.data], { type: m.mime }));
  const el = new Audio(fileUrl), g = r.ctx.createGain();
  el.loop = true; g.gain.value = m.vol; r.ctx.createMediaElementSource(el).connect(g).connect(r.music);
  fileEl = el; void el.play().catch(() => undefined);
}
export function stopMusic(): void {
  stopSong?.(); stopSong = null; current = null; pending = null;
  if (fileEl) { fileEl.pause(); fileEl.removeAttribute('src'); fileEl = null; URL.revokeObjectURL(fileUrl); }
}
/** 換背景音樂。同一首就不重頭播；譜在播放中被改，下一格就會聽到新的。 */
export function setMusic(m: Music | null): void {
  if (m === current) return;
  if (m?.kind === 'song' && current?.kind === 'song' && stopSong && liveEdit) { current = m; return; }
  stopMusic(); current = m;
  if (!m) return;
  if (unlocked) startMusic(m); else pending = m;
}
let liveEdit = false;
/** 編曲中：換譜不停下來，從目前的位置接著播 */
export function setLiveEdit(on: boolean): void { liveEdit = on; }
export const debugAudio = (): { music: Music | null; playing: boolean } => ({ music: current, playing: Boolean(stopSong ?? fileEl) });
