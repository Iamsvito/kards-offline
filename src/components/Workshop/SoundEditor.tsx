import { useEffect, useRef, useState } from 'react';
import { newItemId, useLibrary } from '../../app/libraryStore';
import { decode, playSound } from '../../media/audio';
import { BUILTIN_SOUNDS } from '../../media/builtin';
import { MAX_SOUND_BYTES, type SampleSound, type Sound, type SoundItem, type SynthLayer, type SynthSound, type Wave } from '../../media/types';
import { AUDIO_MIME } from '../../media/validate';
import { errorText, SaveBar, Select, Slider } from './fields';

const WAVE_NAMES: ReadonlyArray<readonly [Wave, string]> = [['noise', '沙沙聲（爆炸、風）'], ['sine', '圓圓的'], ['triangle', '柔柔的'], ['square', '電玩聲'], ['sawtooth', '粗粗的（引擎）']];
const MAX_RECORD = 10;
const rnd = (a: number, b: number): number => a + Math.random() * (b - a);
/** 隨機調一個短音效，數值都在合法範圍內 */
export function randomSynth(): SynthSound {
  const waves: Wave[] = ['noise', 'sine', 'triangle', 'square', 'sawtooth'];
  return { kind: 'synth', layers: Array.from({ length: 1 + Math.floor(Math.random() * 3) }, (_, i): SynthLayer => { const wave = waves[Math.floor(Math.random() * 5)] as Wave, soft = wave === 'square' || wave === 'sawtooth'; return { wave, from: Math.round(2 ** rnd(6.5, 11.5)), to: Math.round(2 ** rnd(5.5, 11.5)), at: i ? Number(rnd(0, 0.25).toFixed(2)) : 0, dur: Number(rnd(0.08, 0.6).toFixed(2)), vol: Number(rnd(0.1, soft ? 0.18 : 0.5).toFixed(2)) }; }) };
}
/** 錄音檔的格式常帶 codecs 參數，只留前面 */
export const cleanMime = (m: string): string => (m.split(';')[0] ?? '').trim().toLowerCase();
export async function readAudio(f: File, max: number): Promise<{ mime: string; data: ArrayBuffer }> {
  if (f.size > max) throw new Error(`檔案太大，上限 ${Math.round(max / 1024 / 1024)} MB`);
  const ext = /\.(\w+)$/.exec(f.name)?.[1]?.toLowerCase() ?? '', guess: Record<string, string> = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac', flac: 'audio/flac', webm: 'audio/webm' };
  const mime = AUDIO_MIME.test(cleanMime(f.type)) ? cleanMime(f.type) : guess[ext];
  if (!mime) throw new Error('這不是能用的聲音檔，請用 MP3、WAV、OGG、M4A');
  return { mime, data: await f.arrayBuffer() };
}

export function SoundEditor({ item, onDone }: { item: SoundItem | null; onDone(id: string | null): void }) {
  const save = useLibrary((s) => s.save);
  const [name, setName] = useState(item?.name ?? ''), [sound, setSound] = useState<Sound | null>(item?.sound ?? null), [error, setError] = useState<string | null>(null);
  const [rec, setRec] = useState<{ stop(): void; since: number } | null>(null), [clock, setClock] = useState(0);
  const file = useRef<HTMLInputElement>(null), stop = useRef<() => void>(() => undefined);
  const hear = (s: Sound): void => { stop.current(); stop.current = playSound(s); };
  const change = (s: Sound, listen = true): void => { setSound(s); if (listen) hear(s); };
  useEffect(() => () => { stop.current(); }, []);
  const recRef = useRef(rec); recRef.current = rec;
  useEffect(() => () => recRef.current?.stop(), []);
  useEffect(() => { if (!rec) return; const t = setInterval(() => { const s = (Date.now() - rec.since) / 1000; setClock(s); if (s >= MAX_RECORD) rec.stop(); }, 100); return () => clearInterval(t); }, [rec]);

  const useData = async (mime: string, data: ArrayBuffer): Promise<void> => {
    const s: SampleSound = { kind: 'sample', mime, data, vol: 1, start: 0, end: 0, rate: 1 };
    try { await decode(data); } catch { throw new Error('瀏覽器讀不出這個聲音檔'); }
    change(s);
  };
  const record = async (): Promise<void> => {
    setError(null);
    try {
      if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') throw new Error('這個瀏覽器不能錄音，可以改用上傳');
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true }), m = new MediaRecorder(stream), parts: Blob[] = [];
      m.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
      m.onstop = () => { for (const t of stream.getTracks()) t.stop(); setRec(null); void new Blob(parts).arrayBuffer().then((b) => useData(cleanMime(m.mimeType) || 'audio/webm', b)).catch((e: unknown) => setError(errorText(e))); };
      m.start(); setClock(0); setRec({ since: Date.now(), stop: () => { if (m.state !== 'inactive') m.stop(); } });
    } catch (e) { setError(e instanceof DOMException ? '沒有拿到麥克風。請在瀏覽器允許使用麥克風，或改用上傳' : errorText(e)); }
  };
  const done = async (): Promise<void> => {
    if (!sound) return;
    const id = item?.id ?? newItemId();
    try { await save({ id, type: 'sound', name: name.trim(), updatedAt: Date.now(), sound }); onDone(id); } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="lab">
      <div className="row big">
        <button type="button" className={rec ? 'danger' : 'primary'} onClick={() => (rec ? rec.stop() : void record())}>{rec ? `錄音中 ${clock.toFixed(1)} 秒，按一下停止` : '用嘴巴錄一個'}</button>
        <button type="button" onClick={() => file.current?.click()}>上傳聲音檔</button>
        <button type="button" onClick={() => change(randomSynth())}>隨機變一個</button>
        <input ref={file} type="file" hidden accept="audio/*,.mp3,.wav,.ogg,.m4a" aria-label="選聲音檔" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) { setError(null); void readAudio(f, MAX_SOUND_BYTES).then((r) => useData(r.mime, r.data)).catch((x: unknown) => setError(errorText(x))); } }} />
      </div>
      <fieldset className="choice"><legend>或從現成的開始改</legend><div className="row">{BUILTIN_SOUNDS.map((b) => <button type="button" key={b.id} onClick={() => change(structuredClone(b.sound))}>{b.name}</button>)}</div></fieldset>
      {sound?.kind === 'sample' && <SampleControls sound={sound} onChange={change} />}
      {sound?.kind === 'synth' && <SynthControls sound={sound} onChange={change} />}
      {sound && <button type="button" className="hear" onClick={() => hear(sound)}>再聽一次</button>}
      <SaveBar name={name} onName={setName} error={error} onCancel={() => onDone(null)} onSave={() => { if (sound) void done(); else setError('先錄一個、上傳，或選一個現成的聲音'); }} />
    </div>
  );
}
function SynthControls({ sound, onChange }: { sound: SynthSound; onChange(s: Sound, listen?: boolean): void }) {
  const set = (i: number, v: Partial<SynthLayer>): void => onChange({ ...sound, layers: sound.layers.map((l, k) => (k === i ? { ...l, ...v } : l)) });
  // 音高用對數，拉桿的手感才平均
  const pitch = (label: string, v: number, fn: (hz: number) => void) => <Slider label={label} value={Math.round(Math.log2(v) * 20)} min={90} max={270} text={v < 150 ? '很低' : v < 400 ? '低' : v < 1200 ? '中' : v < 4000 ? '高' : '很高'} onChange={(x) => fn(Math.max(20, Math.min(12000, Math.round(2 ** (x / 20)))))} />;
  return (
    <div className="layers">
      {sound.layers.map((l, i) => (
        <fieldset key={i} className="layer"><legend>第 {i + 1} 層</legend>
          <Select label="聲音" value={l.wave} options={WAVE_NAMES} onChange={(wave) => set(i, { wave })} />
          {pitch('開頭音高', l.from, (from) => set(i, { from }))}{pitch('結尾音高', l.to, (to) => set(i, { to }))}
          <Slider label="長度" value={l.dur} min={0.02} max={2} step={0.02} text={`${l.dur} 秒`} onChange={(dur) => set(i, { dur })} />
          <Slider label="晚一點開始" value={l.at} min={0} max={2} step={0.02} text={`${l.at} 秒`} onChange={(at) => set(i, { at })} />
          <Slider label="大小聲" value={l.vol} min={0} max={1} step={0.02} text={`${Math.round(l.vol * 100)}%`} onChange={(vol) => set(i, { vol })} />
          {sound.layers.length > 1 && <button type="button" className="quiet" onClick={() => onChange({ ...sound, layers: sound.layers.filter((_, k) => k !== i) })}>拿掉這層</button>}
        </fieldset>
      ))}
      {sound.layers.length < 4 && <button type="button" className="quiet" onClick={() => onChange({ ...sound, layers: [...sound.layers, { wave: 'sine', from: 440, to: 220, at: 0, dur: 0.2, vol: 0.25 }] })}>疊上另一層</button>}
    </div>
  );
}
function SampleControls({ sound, onChange }: { sound: SampleSound; onChange(s: Sound, listen?: boolean): void }) {
  const [buf, setBuf] = useState<AudioBuffer | null>(null), canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let live = true; void decode(sound.data).then((b) => { if (live) setBuf(b); }).catch(() => undefined); return () => { live = false; }; }, [sound.data]);
  const len = buf?.duration ?? 0, end = sound.end || len;
  useEffect(() => {
    const c = canvas.current, g = c?.getContext('2d');
    if (!c || !g || !buf) return;
    const d = buf.getChannelData(0), W = c.width, H = c.height, per = Math.max(1, Math.floor(d.length / W));
    g.clearRect(0, 0, W, H);
    for (let x = 0; x < W; x++) { let m = 0; for (let i = x * per; i < (x + 1) * per && i < d.length; i += 4) m = Math.max(m, Math.abs(d[i] as number)); const t = (x / W) * len; g.fillStyle = t >= sound.start && t <= end ? '#e2ad35' : '#5c7167'; g.fillRect(x, H / 2 - (m * H) / 2, 1, Math.max(1, m * H)); }
  }, [buf, sound.start, end, len]);
  if (!buf) return <p className="muted">讀取聲音中…</p>;
  return (
    <div className="layers">
      <canvas ref={canvas} width={600} height={80} className="waveform" aria-label="聲音的波形" />
      <Slider label="從這裡開始" value={Number(sound.start.toFixed(2))} min={0} max={Number(Math.max(0.01, end - 0.05).toFixed(2))} step={0.01} text={`${sound.start.toFixed(2)} 秒`} onChange={(start) => onChange({ ...sound, start }, false)} />
      <Slider label="到這裡結束" value={Number(end.toFixed(2))} min={Number((sound.start + 0.05).toFixed(2))} max={Number(len.toFixed(2))} step={0.01} text={`${end.toFixed(2)} 秒`} onChange={(v) => onChange({ ...sound, end: v >= len - 0.011 ? 0 : v }, false)} />
      <Slider label="變粗或變尖" value={sound.rate} min={0.4} max={2.5} step={0.05} text={sound.rate === 1 ? '原音' : sound.rate < 1 ? '粗' : '尖'} onChange={(rate) => onChange({ ...sound, rate }, false)} />
      <Slider label="大小聲" value={sound.vol} min={0} max={2} step={0.05} text={`${Math.round(sound.vol * 100)}%`} onChange={(vol) => onChange({ ...sound, vol }, false)} />
    </div>
  );
}
