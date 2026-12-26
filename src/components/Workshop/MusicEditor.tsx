import { useEffect, useRef, useState } from 'react';
import { newItemId, useLibrary } from '../../app/libraryStore';
import { onStep, setLiveEdit, setMusic } from '../../media/audio';
import { BUILTIN_MUSIC } from '../../media/builtin';
import { BASS_ROWS, DRUM_ROWS, LEAD_ROWS, MAX_BARS, MAX_MUSIC_BYTES, STEPS_PER_BAR, type Music, type MusicItem, type ScaleId, type Song } from '../../media/types';
import { errorText, SaveBar, Select, Slider } from './fields';
import { readAudio } from './SoundEditor';

const SCALE_NAMES: ReadonlyArray<readonly [ScaleId, string]> = [['major', '開心'], ['minor', '難過、緊張'], ['march', '行軍'], ['penta', '東方風']];
const LEAD_WAVES: ReadonlyArray<readonly [Song['leadWave'], string]> = [['triangle', '笛子'], ['sine', '哨子'], ['square', '電玩'], ['sawtooth', '銅管']];
const TRACKS = [{ key: 'lead', name: '旋律', rows: LEAD_ROWS }, { key: 'bass', name: '低音', rows: BASS_ROWS }, { key: 'drums', name: '鼓', rows: DRUM_ROWS }] as const;
type TrackKey = (typeof TRACKS)[number]['key'];
const DRUM_NAMES = ['大鼓', '小鼓', '滾奏', '鈸'];
const emptySong = (): Song => ({ kind: 'song', bpm: 110, bars: 2, root: 60, scale: 'major', leadWave: 'triangle', lead: new Array<number>(32).fill(0), bass: new Array<number>(32).fill(0), drums: new Array<number>(32).fill(0) });
/** 改小節數：變長時從頭重複，變短就切掉 */
export function resize(s: Song, bars: number): Song {
  const n = bars * STEPS_PER_BAR, fit = (t: number[]): number[] => Array.from({ length: n }, (_, i) => t[i % t.length] as number);
  return { ...s, bars, lead: fit(s.lead), bass: fit(s.bass), drums: fit(s.drums) };
}
/** 隨機譜：旋律一次只走一兩階，低音踩在和弦根音上，所以怎麼抽都不會太難聽 */
export function randomSong(s: Song, r: () => number = Math.random): Song {
  const n = s.bars * STEPS_PER_BAR, lead = new Array<number>(n).fill(0), bass = new Array<number>(n).fill(0), drums = new Array<number>(n).fill(0);
  const roots = s.scale === 'penta' ? [0, 3, 4, 3] : [0, 3, 4, 5], beat = r() < 0.5 ? 2 : 4;
  let at = 2 + Math.floor(r() * 4);
  for (let i = 0; i < n; i++) {
    const bar = Math.floor(i / 16), root = bar === s.bars - 1 && i % 16 >= 8 ? 0 : (roots[(bar + (bar % 4 ? Math.floor(r() * 2) : 0)) % 4] as number);
    if (i % 2 === 0 && r() < (i % 4 === 0 ? 0.8 : 0.35)) { at = Math.max(0, Math.min(LEAD_ROWS - 1, at + Math.round((r() - 0.5) * 4))); lead[i] = 1 << at; }
    if (i % 4 === 0) bass[i] = 1 << Math.min(BASS_ROWS - 1, i % 8 === 0 ? root : Math.min(6, root + (r() < 0.4 ? 2 : 0)));
    if (i % 8 === 0) drums[i] = 1; else if (i % 8 === 4) drums[i] = 2; else if (i % beat === 0 && r() < 0.3) drums[i] = 2;
  }
  lead[n - 4] = 1; drums[0] = 9;
  return { ...s, lead, bass, drums };
}

export function MusicEditor({ item, onDone }: { item: MusicItem | null; onDone(id: string | null): void }) {
  const save = useLibrary((s) => s.save);
  const [name, setName] = useState(item?.name ?? ''), [music, setTune] = useState<Music>(item?.music ?? emptySong()), [playing, setPlaying] = useState(false), [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  useEffect(() => { setLiveEdit(true); return () => { setLiveEdit(false); setMusic(null); }; }, []);
  useEffect(() => { setMusic(playing ? music : null); }, [playing, music]);
  const upload = async (f: File): Promise<void> => {
    setError(null);
    try { const r = await readAudio(f, MAX_MUSIC_BYTES); setTune({ kind: 'file', mime: r.mime, data: r.data, vol: 1 }); if (!name) setName(f.name.replace(/\.\w+$/, '').slice(0, 24)); setPlaying(true); } catch (e) { setError(errorText(e)); }
  };
  const done = async (): Promise<void> => {
    const id = item?.id ?? newItemId();
    try { await save({ id, type: 'music', name: name.trim(), updatedAt: Date.now(), music }); onDone(id); } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="lab">
      <div className="row big">
        <button type="button" className={playing ? 'danger' : 'primary'} onClick={() => setPlaying(!playing)}>{playing ? '停止' : '播放'}</button>
        {music.kind === 'song' ? <button type="button" onClick={() => { setTune(randomSong(music)); setPlaying(true); }}>隨機來一段</button> : <button type="button" onClick={() => setTune(emptySong())}>改成自己作曲</button>}
        <button type="button" onClick={() => file.current?.click()}>上傳音樂檔</button>
        <input ref={file} type="file" hidden accept="audio/*,.mp3,.wav,.ogg,.m4a" aria-label="選音樂檔" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} />
      </div>
      {music.kind === 'file'
        ? <><p>用的是上傳的音樂檔，{(music.data.byteLength / 1024 / 1024).toFixed(1)} MB，會一直重複播放。</p><Slider label="大小聲" value={music.vol} min={0} max={2} step={0.05} text={`${Math.round(music.vol * 100)}%`} onChange={(vol) => setTune({ ...music, vol })} /></>
        : <SongGrid song={music} onChange={setTune} playing={playing} />}
      <SaveBar name={name} onName={setName} error={error} onCancel={() => onDone(null)} onSave={() => void done()} />
    </div>
  );
}
function SongGrid({ song, onChange, playing }: { song: Song; onChange(s: Song): void; playing: boolean }) {
  const [bar, setBar] = useState(0), [step, setStep] = useState(-1), [follow, setFollow] = useState(true);
  const paint = useRef<{ on: boolean; key: string } | null>(null), latest = useRef(song);
  latest.current = song;
  useEffect(() => onStep(setStep), []);
  useEffect(() => { if (!playing) setStep(-1); }, [playing]);
  const shown = playing && follow && step >= 0 ? Math.floor(step / STEPS_PER_BAR) : Math.min(bar, song.bars - 1);
  const set = (key: TrackKey, i: number, row: number, on: boolean): void => {
    const s = latest.current, t = [...s[key]], v = t[i] ?? 0, next = on ? v | (1 << row) : v & ~(1 << row);
    if (next === v) return;
    t[i] = next; latest.current = { ...s, [key]: t }; onChange(latest.current);
  };
  const cell = (e: { clientX: number; clientY: number }): { key: TrackKey; i: number; row: number } | null => {
    const d = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.dataset;
    return d?.track ? { key: d.track as TrackKey, i: Number(d.i), row: Number(d.row) } : null;
  };
  const down = (e: React.PointerEvent): void => { const c = cell(e); if (!c) return; setFollow(false); setBar(shown); const on = !(((song[c.key][c.i] ?? 0) >> c.row) & 1); paint.current = { on, key: c.key }; (e.target as HTMLElement).releasePointerCapture?.(e.pointerId); set(c.key, c.i, c.row, on); };
  const move = (e: React.PointerEvent): void => { const p = paint.current; if (!p) return; const c = cell(e); if (c?.key === p.key) set(c.key, c.i, c.row, p.on); };
  const copyPrev = (): void => { const s = { ...song }; for (const { key } of TRACKS) { const t = [...s[key]]; for (let i = 0; i < STEPS_PER_BAR; i++) t[shown * STEPS_PER_BAR + i] = t[(shown - 1) * STEPS_PER_BAR + i] as number; s[key] = t; } onChange(s); };
  const clear = (): void => { const s = { ...song }; for (const { key } of TRACKS) s[key] = s[key].map((v, i) => (Math.floor(i / STEPS_PER_BAR) === shown ? 0 : v)); onChange(s); };
  return (
    <>
      <fieldset className="choice"><legend>從現成的曲子開始改</legend><div className="row">{BUILTIN_MUSIC.map((b) => <button type="button" key={b.id} onClick={() => { if (b.music.kind === 'song') { onChange(structuredClone(b.music)); setBar(0); } }}>{b.name}</button>)}</div></fieldset>
      <div className="form-grid">
        <Select label="感覺" value={song.scale} options={SCALE_NAMES} onChange={(scale) => onChange({ ...song, scale })} />
        <Select label="旋律的樂器" value={song.leadWave} options={LEAD_WAVES} onChange={(leadWave) => onChange({ ...song, leadWave })} />
        <Slider label="速度" value={song.bpm} min={50} max={200} onChange={(bpm) => onChange({ ...song, bpm })} />
        <Slider label="整首調高調低" value={song.root} min={48} max={72} text={song.root === 60 ? '中間' : song.root > 60 ? `高 ${song.root - 60}` : `低 ${60 - song.root}`} onChange={(root) => onChange({ ...song, root })} />
        <Slider label="小節數" value={song.bars} min={1} max={MAX_BARS} onChange={(bars) => onChange(resize(song, bars))} />
      </div>
      <div className="row" role="group" aria-label="小節">
        {Array.from({ length: song.bars }, (_, i) => <button type="button" key={i} className="bar-tab" aria-label={`第 ${i + 1} 小節`} aria-pressed={shown === i} onClick={() => { setFollow(false); setBar(i); }}>{i + 1}</button>)}
        {playing && !follow && <button type="button" className="quiet" onClick={() => setFollow(true)}>跟著播放翻頁</button>}
        {shown > 0 && <button type="button" className="quiet" onClick={copyPrev}>複製前一小節</button>}
        <button type="button" className="quiet" onClick={clear}>清空這小節</button>
      </div>
      <div className="grids" onPointerDown={down} onPointerMove={move} onPointerUp={() => { paint.current = null; }} onPointerLeave={() => { paint.current = null; }} onPointerCancel={() => { paint.current = null; }}>
        {TRACKS.map(({ key, name, rows }) => (
          <div key={key} className={`grid-track ${key}`} role="group" aria-label={name}><b>{name}</b>
            <div className="cells">{Array.from({ length: rows }, (_, k) => rows - 1 - k).map((row) => Array.from({ length: STEPS_PER_BAR }, (_, c) => {
              const i = shown * STEPS_PER_BAR + c, on = Boolean(((song[key][i] ?? 0) >> row) & 1);
              return <button type="button" key={`${row}-${c}`} data-track={key} data-i={i} data-row={row} className={`${on ? 'on' : ''}${step === i ? ' now' : ''}${c % 4 === 0 ? ' beat' : ''}`} aria-pressed={on}
                aria-label={`${name}第 ${c + 1} 格，${key === 'drums' ? DRUM_NAMES[row] : `第 ${row + 1} 音`}`} onClick={(e) => { if (e.detail === 0) set(key, i, row, !on); }} />;
            }))}</div>
          </div>
        ))}
      </div>
      <p className="muted">點格子放音符，按住拖過去可以一次畫很多格。越上面音越高；鼓由下往上是大鼓、小鼓、滾奏、鈸。</p>
    </>
  );
}
