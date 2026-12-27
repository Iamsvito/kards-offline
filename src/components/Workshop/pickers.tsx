import { useState } from 'react';
import { getItem, isBuiltin, listItems, useLibrary } from '../../app/libraryStore';
import { playRef } from '../../app/media';
import type { CardDef } from '../../cards/Card';
import { NONE, type ItemOf, type ItemType } from '../../media/types';
import { Dialog } from './fields';
import { FxEditor, FxStage } from './FxEditor';
import { ImageEditor } from './ImageEditor';
import { MusicEditor } from './MusicEditor';
import { SoundEditor } from './SoundEditor';
import { StyleEditor } from './StyleEditor';

export type LabType = Exclude<ItemType, 'theme'>;
export const LAB_NAMES: Record<LabType, string> = { sound: '音效', music: '音樂', fx: '特效', style: '卡面樣式', image: '背景圖片' };
/** 五種作品的編輯畫面，工坊的分頁和製卡時的小視窗共用 */
export function Editor({ type, item, sample, onDone }: { type: LabType; item: ItemOf<LabType> | null; sample?: CardDef | undefined; onDone(id: string | null): void }) {
  if (type === 'sound') return <SoundEditor item={item?.type === 'sound' ? item : null} onDone={onDone} />;
  if (type === 'music') return <MusicEditor item={item?.type === 'music' ? item : null} onDone={onDone} />;
  if (type === 'fx') return <FxEditor item={item?.type === 'fx' ? item : null} onDone={onDone} />;
  if (type === 'image') return <ImageEditor item={item?.type === 'image' ? item : null} onDone={onDone} />;
  return <StyleEditor item={item?.type === 'style' ? item : null} sample={sample} onDone={onDone} />;
}
/** 選一件作品，可以試聽、試看，也可以當場做一個新的 */
export function MediaPicker({ type, label, value, sample, allowNone = true, fallback = '預設', onChange }: { type: LabType; label: string; value: string | undefined; sample?: CardDef | undefined; allowNone?: boolean; fallback?: string; onChange(ref: string | undefined): void }) {
  const items = useLibrary((s) => s.items), list = listItems(items, type), mine = list.filter((i) => !isBuiltin(i.id)), core = list.filter((i) => isBuiltin(i.id));
  const [open, setOpen] = useState<'new' | 'edit' | null>(null), [tick, setTick] = useState(0);
  const now = getItem(type, value), gone = value !== undefined && value !== NONE && !now;
  return (
    <div className="picker">
      <label><span>{label}</span>
        <select value={gone ? '' : (value ?? '')} onChange={(e) => { const v = e.target.value; onChange(v || undefined); if (type === 'sound' && v && v !== NONE) playRef(v); if (type === 'fx') setTick((t) => t + 1); }}>
          <option value="">{fallback}</option>
          {allowNone && <option value={NONE}>不要{LAB_NAMES[type]}</option>}
          {mine.length > 0 && <optgroup label="我做的">{mine.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>}
          {core.length > 0 && <optgroup label="內建">{core.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}</optgroup>}
        </select></label>
      {now?.type === 'image' && <img className="thumb" src={now.image.src} alt="" />}
      <div className="row">
        {type === 'sound' && now && <button type="button" className="quiet" onClick={() => playRef(now.id)}>聽聽看</button>}
        {type === 'fx' && now && <button type="button" className="quiet" onClick={() => setTick(tick + 1)}>看看</button>}
        {now && !isBuiltin(now.id) && <button type="button" className="quiet" onClick={() => setOpen('edit')}>修改</button>}
        <button type="button" onClick={() => setOpen('new')}>{type === 'image' ? '上傳或自己畫' : '自己做一個'}</button>
      </div>
      {gone && <p className="warn">原本選的作品已經刪除，現在用預設。</p>}
      {type === 'fx' && now?.type === 'fx' && tick > 0 && <FxStage fx={now.fx} tick={tick} height={130} />}
      {open && <Dialog title={`${open === 'edit' ? '修改' : '做一個'}${LAB_NAMES[type]}`} onClose={() => setOpen(null)}><Editor type={type} item={open === 'edit' ? (now as ItemOf<LabType>) : null} sample={sample} onDone={(id) => { setOpen(null); if (id) onChange(id); }} /></Dialog>}
    </div>
  );
}
