import { useRef, useState } from 'react';
import { MAX_FILE, readText } from '../../app/readText';
import { useApp } from '../../app/store';
import type { CardDef } from '../../cards/Card';
import type { CardDatabase } from '../../cards/CardDatabase';
import { importCsv, importJson, type ImportResult } from '../../cards/CardLoader';
import { deckFromCards } from '../../deck/DeckBuilder';
import type { Deck } from '../../deck/DeckValidator';
import { isPack, readPack } from '../../media/pack';
import type { LibraryItem } from '../../media/types';

export const UPLOAD_DECK = 'upload-once';
/** 只給一場對局用的卡和作品，不寫進資料庫 */
export interface OneBattle { db: CardDatabase; deck: Deck; items: LibraryItem[]; cards: number; notes: string[] }

export function readOnce(files: Array<{ name: string; text: string }>, db: CardDatabase): OneBattle | string[] {
  const cards = new Map<string, CardDef>(), items: LibraryItem[] = [], notes: string[] = [];
  for (const f of files) {
    let r: ImportResult & { items?: LibraryItem[] };
    if (/\.csv$/i.test(f.name)) r = importCsv(f.text, db);
    else { let raw: unknown = null; try { raw = JSON.parse(f.text); } catch { /* importJson 會說明 */ } r = isPack(raw) ? readPack(raw, db) : importJson(f.text, db); }
    for (const c of r.cards) cards.set(c.id, c);
    items.push(...(r.items ?? [])); notes.push(...[...r.errors, ...r.notes].map((n) => `${f.name}：${n}`));
  }
  const all = [...cards.values()], merged = db.with(all), deck = deckFromCards(all, merged, UPLOAD_DECK);
  return deck ? { db: merged, deck: { ...deck, name: '上傳的卡', description: '用這次上傳的卡組成，不夠的用內建卡補滿。' }, items, cards: all.length, notes } : [...notes, '檔案裡沒有能放進牌組的卡'];
}
export function OwnCards({ own, onChange }: { own: OneBattle | null; onChange(o: OneBattle | null): void }) {
  const { db, say } = useApp(), input = useRef<HTMLInputElement>(null), [over, setOver] = useState(false), [problems, setProblems] = useState<string[]>([]);
  const load = async (files: File[]): Promise<void> => {
    if (!files.length) return;
    if (files.some((f) => !/\.(json|csv)$/i.test(f.name))) { say('只能上傳 JSON 或 CSV 檔'); return; }
    if (files.reduce((n, f) => n + f.size, 0) > MAX_FILE) { say('檔案太大，合計上限 20 MB'); return; }
    try {
      const r = readOnce(await Promise.all(files.map(async (f) => ({ name: f.name, text: await readText(f) }))), db);
      if (Array.isArray(r)) { setProblems(r); onChange(null); } else { setProblems(r.notes); onChange(r); }
    } catch { say('檔案讀不出來'); }
  };
  return (
    <section className={`db-drop${over ? ' over' : ''}`} aria-label="這場用自己的卡" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void load([...e.dataTransfer.files]); }}>
      <div className="row"><button type="button" onClick={() => input.current?.click()}>從電腦上傳卡牌</button>{own && <><b role="status">已加入 {own.cards} 張卡，只有這場能用</b><button type="button" className="quiet" onClick={() => { setProblems([]); onChange(null); }}>拿掉</button></>}</div>
      <input ref={input} type="file" hidden multiple accept=".json,.csv" aria-label="這場要用的卡牌檔案" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ''; void load(l); }} />
      {!own && <p className="muted">選工坊或圖鑑匯出的 JSON，或卡牌範本的 CSV，也可以直接拖到這裡。卡只在這場對局有效，不會存進圖鑑。</p>}
      {problems.length > 0 && <ul className="db-changes" role="alert">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>}
    </section>
  );
}
