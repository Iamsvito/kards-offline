import { useRef, useState } from 'react';
import { getItem, isBuiltin, listItems, useLibrary } from '../../app/libraryStore';
import { playlistOf, songIds } from '../../media/playlist';
import { MAX_PLAYLIST, NONE, type MusicItem, type Playlist } from '../../media/types';
import { Dialog } from './fields';
import { MusicEditor } from './MusicEditor';
import { uploadFiles } from './upload';

type Value = string | Playlist | undefined;
/** 一個畫面的背景音樂：一首就重複播，多首就輪流或隨機播 */
export function PlaylistPicker({ label, value, fallback, onChange }: { label: string; value: Value; fallback: string; onChange(v: Value): void }) {
  const items = useLibrary((s) => s.items), ids = songIds(value), shuffle = typeof value === 'object' && value.shuffle, full = ids.length >= MAX_PLAYLIST;
  const [edit, setEdit] = useState<MusicItem | 'new' | null>(null), [busy, setBusy] = useState(false), [errors, setErrors] = useState<string[]>([]);
  const file = useRef<HTMLInputElement>(null), latest = useRef({ ids, shuffle, onChange });
  latest.current = { ids, shuffle, onChange };
  const left = listItems(items, 'music').filter((i) => !ids.includes(i.id)), mine = left.filter((i) => !isBuiltin(i.id)), core = left.filter((i) => isBuiltin(i.id));
  // 上傳要等一下，加進去時用當下的清單，才不會蓋掉等待期間的改動
  const add = (more: string[]): void => { const n = latest.current; n.onChange(playlistOf([...new Set([...n.ids, ...more])].slice(0, MAX_PLAYLIST), n.shuffle)); };
  const swap = (i: number): void => { const n = [...ids]; [n[i - 1], n[i]] = [n[i] as string, n[i - 1] as string]; onChange(playlistOf(n, shuffle)); };
  const upload = async (files: File[]): Promise<void> => {
    setBusy(true); setErrors([]);
    const r = await uploadFiles('music', files);
    setBusy(false); setErrors(r.errors); if (r.ids.length) add(r.ids);
  };
  return (
    <div className="picker playlist" role="group" aria-label={label}>
      <b>{label}</b>
      {ids.length === 0 && <p className="muted">{value === NONE ? '不放音樂' : `預設：${getItem('music', fallback)?.name ?? ''}`}</p>}
      {ids.length > 0 && <ol>{ids.map((id, i) => { const song = getItem('music', id), name = song?.name ?? '已經刪除的歌'; return (
        <li key={id}><span className={song ? '' : 'warn'}>{name}</span>
          {song && !isBuiltin(id) && <button type="button" className="quiet" aria-label={`修改「${name}」`} onClick={() => setEdit(song)}>修改</button>}
          {i > 0 && <button type="button" className="quiet" aria-label={`把「${name}」往上移`} onClick={() => swap(i)}>往上</button>}
          <button type="button" className="quiet" aria-label={`拿掉「${name}」`} onClick={() => onChange(playlistOf(ids.filter((x) => x !== id), shuffle))}>拿掉</button></li>); })}</ol>}
      {ids.length > 1 && <label className="check"><input type="checkbox" checked={shuffle} onChange={(e) => onChange(playlistOf(ids, e.target.checked))} />隨機播放</label>}
      <select aria-label={`${label}：加一首`} value="" disabled={full} onChange={(e) => { if (e.target.value) add([e.target.value]); }}>
        <option value="">{full ? `最多 ${MAX_PLAYLIST} 首` : ids.length ? '再加一首…' : '選一首…'}</option>
        {mine.length > 0 && <optgroup label="我的">{mine.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>}
        {core.length > 0 && <optgroup label="內建">{core.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>}
      </select>
      <div className="row">
        <button type="button" disabled={busy || full} onClick={() => file.current?.click()}>{busy ? '上傳中…' : '上傳音樂'}</button>
        <button type="button" disabled={full} onClick={() => setEdit('new')}>自己做一個</button>
        {value !== NONE && <button type="button" className="quiet" onClick={() => onChange(NONE)}>不放音樂</button>}
        {value !== undefined && <button type="button" className="quiet" onClick={() => onChange(undefined)}>用預設</button>}
        <input ref={file} type="file" hidden multiple accept="audio/*,.mp3,.wav,.ogg,.m4a" aria-label={`${label}：選音樂檔`} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void upload(f); }} />
      </div>
      {errors.map((t) => <p key={t} className="warn" role="alert">{t}</p>)}
      {edit && <Dialog title={edit === 'new' ? '做一個音樂' : '修改音樂'} onClose={() => setEdit(null)}><MusicEditor item={edit === 'new' ? null : edit} onDone={(id) => { setEdit(null); if (id) add([id]); }} /></Dialog>}
    </div>
  );
}
