import { TrackOrder } from './playlist';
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
/** 播放清單；編曲試聽時是 null */
let list: TrackOrder<Music> | null = null, failures = 0;
/** 格子譜很短，在清單裡至少重複到這麼久才換下一首 */
const SONG_SECONDS = 60;
const loops = (): boolean => !list || list.tracks.length < 2;
const stepListeners = new Set<(step: number) => void>();
/** 編曲畫面用：目前播到第幾格 */
export function onStep(fn: (step: number) => void): () => void { stepListeners.add(fn); return () => { stepListeners.delete(fn); }; }
const trackListeners = new Set<() => void>();
export function onTrack(fn: () => void): () => void { trackListeners.add(fn); return () => { trackListeners.delete(fn); }; }
export const nowPlaying = (): Music | null => current;
const change = (m: Music | null): void => { current = m; for (const fn of trackListeners) fn(); };

function runSong(r: Rig, get: () => Song): () => void {
  const bus = r.ctx.createGain(); bus.connect(r.music);
  let step = 0, next = r.ctx.currentTime + 0.06, played = 0, timer: ReturnType<typeof setTimeout> | null = null;
  // 每 60 毫秒把接下來 0.25 秒的音排進去，畫面忙的時候節奏也不會亂
  const tick = (): void => {
    if (r.ctx.state !== 'running' || timer) return;
    if (next < r.ctx.currentTime) next = r.ctx.currentTime + 0.03;
    while (next < r.ctx.currentTime + 0.25) {
      const s = get(), at = step % songSteps(s);
      if (at === 0 && played >= SONG_SECONDS && !loops()) { timer = setTimeout(nextTrack, (next - r.ctx.currentTime) * 1000); return; }
      playStep(r.ctx, bus, s, at, next);
      if (stepListeners.size) { const wait = (next - r.ctx.currentTime) * 1000; setTimeout(() => { for (const fn of stepListeners) fn(at); }, wait); }
      next += stepSeconds(s); played += stepSeconds(s); step = at + 1;
    }
  };
  const id = setInterval(tick, 60); tick();
  return () => { clearInterval(id); if (timer) clearTimeout(timer); bus.gain.setTargetAtTime(0, r.ctx.currentTime, 0.04); setTimeout(() => bus.disconnect(), 300); };
}
function startMusic(m: Music): void {
  const r = getRig();
  if (!r) return;
  if (m.kind === 'song') { failures = 0; stopSong = runSong(r, () => (current?.kind === 'song' ? current : m)); return; }
  fileUrl = URL.createObjectURL(new Blob([m.data], { type: m.mime }));
  const el = new Audio(fileUrl), g = r.ctx.createGain();
  el.loop = loops(); g.gain.value = m.vol; r.ctx.createMediaElementSource(el).connect(g).connect(r.music);
  el.onplaying = () => { failures = 0; };
  el.onended = () => { if (fileEl === el) nextTrack(); };
  // 讀不出來的檔案就跳過；整張清單都壞掉時停下來，不會一直重試
  el.onerror = () => { if (fileEl === el && list && !loops() && ++failures < list.tracks.length) nextTrack(); };
  fileEl = el; void el.play().catch(() => undefined);
}
function silence(): void {
  stopSong?.(); stopSong = null; pending = null;
  if (fileEl) { const el = fileEl; fileEl = null; el.pause(); el.removeAttribute('src'); URL.revokeObjectURL(fileUrl); }
}
function begin(m: Music | null): void {
  silence(); change(m);
  if (!m) return;
  if (unlocked) startMusic(m); else pending = m;
}
export function stopMusic(): void { list = null; begin(null); }
/** 換背景音樂。同一首就不重頭播；譜在播放中被改，下一格就會聽到新的。 */
export function setMusic(m: Music | null): void {
  if (m === current && !list) return;
  list = null;
  if (m?.kind === 'song' && current?.kind === 'song' && stopSong && liveEdit) { change(m); return; }
  begin(m);
}
/** 播放一張清單。內容沒變就不動；正在播的歌還在新清單裡，就接著播完。 */
export function setPlaylist(tracks: Music[], shuffle: boolean): void {
  if (list && list.shuffle === shuffle && list.tracks.length === tracks.length && list.tracks.every((t, i) => t === tracks[i])) return;
  if (!tracks.length) { if (list || current) stopMusic(); return; }
  const keep = current ? tracks.indexOf(current) : -1;
  list = new TrackOrder(tracks, shuffle, keep < 0 ? undefined : keep); failures = 0;
  if (keep < 0) begin(list.now); else if (fileEl) fileEl.loop = loops();
}
/** 換到清單的下一首；只有一首時不做事 */
export function nextTrack(): void { if (list && !loops()) begin(list.next()); }
let liveEdit = false;
/** 編曲中：換譜不停下來，從目前的位置接著播 */
export function setLiveEdit(on: boolean): void { liveEdit = on; }
export const debugAudio = (): { music: Music | null; playing: boolean } => ({ music: current, playing: Boolean(stopSong ?? fileEl) });
