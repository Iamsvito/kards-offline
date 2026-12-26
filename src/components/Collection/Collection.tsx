import { useMemo, useRef, useState } from 'react';
import { go } from '../../app/router';
import { useApp } from '../../app/store';
import { exportJson } from '../../cards/CardLoader';
import { queryCards, type CardQuery } from '../../deck/DeckBuilder';
import { nations } from '../../nations/NationRegistry';
import { CardDetail, CardView } from '../Card/CardView';
import { CardFilters } from '../DeckBuilder/CardFilters';
import { Screen } from '../GameMenu/Screen';

const MAX_FILE = 20 * 1024 * 1024;
/** Excel 存的 CSV 常常是 Big5，不是 UTF-8 時改用 Big5 讀 */
async function readText(f: File): Promise<string> {
  const buf = await f.arrayBuffer();
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch { return new TextDecoder('big5').decode(buf); }
}
export function Collection() {
  const { db, customCards, importCards, deleteCard, userDecks, say } = useApp();
  const [q, setQ] = useState<CardQuery>({ sort: 'nation' }), [open, setOpen] = useState<string | null>(null);
  const [report, setReport] = useState<string[]>([]), [asking, setAsking] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const all = useMemo(() => nations.all().map((n) => n.id), []);
  const cards = useMemo(() => queryCards(db, { ...q, nations: q.nations?.length ? q.nations : all }), [db, q, all]);
  const load = async (f: File): Promise<void> => {
    if (f.size > MAX_FILE) { say('檔案太大，上限 20 MB'); return; }
    try {
      const r = await importCards(await readText(f), /\.json$/i.test(f.name) ? 'json' : 'csv');
      setReport([`匯入 ${r.cards.length} 張卡${r.errors.length ? `，${r.errors.length} 張沒有匯入` : ''}。`, ...r.errors, ...r.notes]);
    } catch { setReport(['卡牌沒有存成功，瀏覽器的儲存空間可能滿了。']); }
  };
  const save = (): void => {
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([exportJson(customCards)], { type: 'application/json' })); a.download = '匯入的卡牌.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  };
  const card = open ? db.find(open) : undefined, uses = open ? userDecks.filter((d) => d.cards[open]).length : 0;
  return (
    <Screen wide title="卡牌圖鑑" actions={<><button type="button" onClick={save} disabled={!customCards.length}>匯出匯入的卡</button><button type="button" className="primary" onClick={() => file.current?.click()}>匯入卡牌</button></>}>
      <input ref={file} type="file" hidden accept=".json,.csv" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f); }} />
      {report.length > 0 && <div className="report" role="status">{report.map((r, i) => <p key={i}>{r}</p>)}<button type="button" className="quiet" onClick={() => setReport([])}>知道了</button></div>}
      <CardFilters q={q} onChange={setQ} nationIds={all} />
      <p className="muted">{cards.length} 張卡。可以匯入 JSON，或《紙上談兵》卡牌工坊的 CSV。</p>
      <div className="card-grid">{cards.map((c) => <button type="button" key={c.id} className="pool-card" aria-label={c.name} onClick={() => { setOpen(c.id); setAsking(false); }}><CardView card={c} db={db} size="md" /></button>)}</div>
      {cards.length === 0 && <p className="empty">沒有符合的卡，換個條件試試。</p>}
      {card && <div className="modal" onClick={() => setOpen(null)}><div className="panel detail" role="dialog" aria-label={card.name} onClick={(e) => e.stopPropagation()}>
        <CardDetail card={card} db={db}>
          <p className="muted">代號 {card.id}</p>
          <button type="button" onClick={() => go('workshop', `copy-${card.id}`)}>拿來改成自己的卡</button>
          {customCards.some((c) => c.id === card.id) && <button type="button" onClick={() => go('workshop', `card-${card.id}`)}>到工坊修改</button>}
          {card.set === 'imported' || customCards.some((c) => c.id === card.id) ? <button type="button" className={asking ? 'danger' : ''} onClick={() => { if (!asking) { setAsking(true); return; } void deleteCard(card.id); setOpen(null); }}>{asking ? (uses ? `有 ${uses} 副牌組用到，確定刪除` : '確定刪除') : '刪除這張卡'}</button> : null}
        </CardDetail>
        <button type="button" className="quiet" onClick={() => setOpen(null)}>關閉</button>
      </div></div>}
    </Screen>
  );
}
