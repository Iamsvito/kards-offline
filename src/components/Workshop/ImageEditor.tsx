import { useRef, useState } from 'react';
import { pictureFrom, readPicture } from '../../app/image';
import { newItemId, useLibrary } from '../../app/libraryStore';
import { pictureContrast } from '../../media/style';
import type { ImageItem, Picture } from '../../media/types';
import { BackdropView } from '../Backdrop/Backdrop';
import { DrawPad } from './DrawPad';
import { errorText, SaveBar, Slider } from './fields';
import { nameOf } from './upload';

/** 上傳或畫一張背景圖片，決定裁切時留哪裡、要多暗 */
export function ImageEditor({ item, onDone }: { item: ImageItem | null; onDone(id: string | null): void }) {
  const save = useLibrary((s) => s.save);
  const [name, setName] = useState(item?.name ?? ''), [pic, setPic] = useState<Picture | null>(item?.image ?? null), [draw, setDraw] = useState(false), [error, setError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const set = (v: Partial<Picture>): void => { if (pic) setPic({ ...pic, ...v }); };
  const upload = async (f: File): Promise<void> => { setError(null); try { setPic(await readPicture(f)); setDraw(false); if (!name) setName(nameOf(f)); } catch (e) { setError(errorText(e)); } };
  const drawn = (src: string): void => { if (!src) { setPic(null); return; } void pictureFrom(src).then((n) => setPic((old) => ({ ...n, x: old?.x ?? 50, y: old?.y ?? 50 }))).catch((e: unknown) => setError(errorText(e))); };
  const done = async (): Promise<void> => {
    if (!pic) { setError('先上傳或畫一張圖'); return; }
    const id = item?.id ?? newItemId();
    try { await save({ id, type: 'image', name: name.trim(), updatedAt: Date.now(), image: pic }); onDone(id); } catch (e) { setError(errorText(e)); }
  };
  return (
    <div className="lab">
      <div className="row big"><button type="button" className={pic ? '' : 'primary'} onClick={() => file.current?.click()}>{pic ? '換一張圖' : '上傳圖片'}</button><button type="button" onClick={() => setDraw(!draw)}>{draw ? '收起畫板' : '自己畫'}</button>
        <input ref={file} type="file" hidden accept="image/*" aria-label="選背景圖片" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void upload(f); }} /></div>
      {draw && <DrawPad label="畫背景圖片" width={1280} height={720} initial={pic?.src} onChange={drawn} />}
      {pic && <>
        <div className="pic-preview">{[['電腦', 'wide'], ['手機直拿', 'tall']].map(([label, shape]) => <figure key={shape}><div className={shape}><BackdropView picture={pic} /><b>標題文字</b><span>一般的說明文字</span></div><figcaption>{label}</figcaption></figure>)}</div>
        <div className="form-grid">
          <Slider label="調暗" value={Math.round(pic.dim * 100)} min={0} max={90} step={5} text={`${Math.round(pic.dim * 100)}%`} onChange={(v) => set({ dim: v / 100 })} />
          <Slider label="左右留哪邊" value={pic.x} min={0} max={100} step={5} text={pic.x === 50 ? '中間' : pic.x < 50 ? '偏左' : '偏右'} onChange={(x) => set({ x })} />
          <Slider label="上下留哪邊" value={pic.y} min={0} max={100} step={5} text={pic.y === 50 ? '中間' : pic.y < 50 ? '偏上' : '偏下'} onChange={(y) => set({ y })} />
        </div>
        {pictureContrast(pic) < 3 && <p className="warn" role="status">圖太亮，字會看不清楚，建議再調暗一點。</p>}
        <p className="muted">畫面和圖片的長寬比不同時會裁掉一部分，用「留哪邊」決定保留的位置。</p></>}
      <SaveBar name={name} onName={setName} error={error} onCancel={() => onDone(null)} onSave={() => void done()} />
    </div>
  );
}
