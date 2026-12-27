import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { useBattle } from '../../app/battleStore';
import { getItem, isBuiltin, listItems, useLibrary } from '../../app/libraryStore';
import { playRef } from '../../app/media';
import { go } from '../../app/router';
import { useApp } from '../../app/store';
import type { CardDef } from '../../cards/Card';
import { blankCard, newCardId } from '../../cards/effectForm';
import { deckFromCards, PRESET_DECKS } from '../../deck/DeckBuilder';
import { DEFAULT_TERRAIN } from '../../engine/rules';
import { cardImage } from '../../app/cardImage';
import { cardRefs, themeRefs } from '../../media/pack';
import { nowPlaying, onTrack, setMusic } from '../../media/audio';
import type { ItemOf, Theme } from '../../media/types';
import { CardView } from '../Card/CardView';
import { Screen } from '../GameMenu/Screen';
import { CardEditor } from './CardEditor';
import { loadDraft } from './draft';
import { Dialog, errorText } from './fields';
import { FxStage } from './FxEditor';
import { Editor, LAB_NAMES, type LabType } from './pickers';
import { ThemePanel } from './ThemePanel';
import { uploadFiles } from './upload';

const TABS = [['cards', '卡牌'], ['sound', '音效'], ['music', '音樂'], ['image', '背景圖片'], ['fx', '特效'], ['style', '卡面樣式'], ['theme', '套用到遊戲']] as const;
const MAX_PACK = 400 * 1024 * 1024;
export function download(name: string, data: Blob): void { const a = document.createElement('a'); a.href = URL.createObjectURL(data); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 10000); }
const safeName = (s: string): string => s.replace(/[\\/:*?"<>|]/g, '_').slice(0, 40) || '作品';

export function Workshop({ param }: { param: string }) {
  const { db, say } = useApp();
  if (param === 'new' || param === 'draft' || param.startsWith('card-') || param.startsWith('copy-')) {
    const found = db.find(param.slice(5));
    const start = param === 'draft' ? (loadDraft() ?? blankCard()) : param === 'new' ? blankCard() : found ? (param.startsWith('copy-') ? copyOf(found) : found) : null;
    if (!start) return <Screen title="卡牌工坊" back="workshop"><p className="empty">找不到這張卡，可能已經刪除。</p></Screen>;
    return <Studio key={param} start={start} />;
  }
  const tab = TABS.find(([id]) => id === param)?.[0] ?? 'cards';
  return <Hub tab={tab} say={say} />;
}
export const copyOf = (c: CardDef): CardDef => { const { token: _, pendingText: _p, ...rest } = c; return { ...structuredClone(rest), id: newCardId(), name: `${c.name}改`.slice(0, 20), set: 'workshop', status: 'EFFECT_IMPLEMENTED' }; };
function Studio({ start }: { start: CardDef }) {
  // 只取一次，存檔後 db 更新不會把編輯中的內容換掉
  const [first] = useState(start);
  return <Screen wide title={first.name ? `修改「${first.name}」` : '畫一張新卡'} back="workshop"><CardEditor start={first} onDone={() => go('workshop', 'cards')} /></Screen>;
}
function Hub({ tab, say }: { tab: (typeof TABS)[number][0]; say(t: string): void }) {
  const { importPack, exportPack, customCards } = useApp(), library = useLibrary();
  const [report, setReport] = useState<string[]>([]), [theme, setTheme] = useState<Theme | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const load = async (f: File): Promise<void> => {
    if (f.size > MAX_PACK) { say('檔案太大，上限 400 MB'); return; }
    try {
      const r = await importPack(await f.text());
      setReport([`匯入 ${r.cards.length} 張卡、${r.items} 件作品${r.errors.length ? `，${r.errors.length} 件沒有匯入` : ''}。`, ...r.errors, ...r.notes]); setTheme(r.theme);
    } catch (e) { setReport([errorText(e)]); }
  };
  const exportAll = (): void => {
    // 作品包是一個很長的字串，超過瀏覽器的上限會丟出錯誤
    try { const b = new Blob([exportPack('我的作品包', null)], { type: 'application/json' }); if (b.size > MAX_PACK) throw new Error('太大'); download('我的作品包.json', b); } catch { say('作品加起來太大，沒辦法包成一個檔案。先刪掉一些上傳的音樂再試'); }
  };
  const empty = customCards.length === 0 && library.items.length === 0;
  return (
    <Screen wide title="卡牌工坊" actions={<><button type="button" disabled={!customCards.length} title="只有卡牌和它們用到的作品，給「上傳卡牌到GitHub」用" onClick={() => download('我的卡牌.json', new Blob([exportPack('我的卡牌', customCards)], { type: 'application/json' }))}>匯出上傳用</button><button type="button" disabled={empty} onClick={exportAll}>全部匯出</button><button type="button" onClick={() => file.current?.click()}>匯入作品包</button></>}>
      <input ref={file} type="file" hidden accept=".json" aria-label="選作品包" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void load(f); }} />
      {report.length > 0 && <div className="report" role="status">{report.map((r, i) => <p key={i}>{r}</p>)}
        <div className="row">{theme && <button type="button" className="primary" onClick={() => { void library.setTheme(theme).then(() => { say('已套用這包的音樂、音效、背景圖片和戰場'); setTheme(null); setReport([]); }).catch((e: unknown) => say(errorText(e))); }}>也套用這包的遊戲設定</button>}<button type="button" className="quiet" onClick={() => { setReport([]); setTheme(null); }}>知道了</button></div></div>}
      <div className="tabs" role="tablist" aria-label="工坊分頁">{TABS.map(([id, name]) => <button type="button" role="tab" key={id} aria-selected={tab === id} onClick={() => go('workshop', id)}>{name}</button>)}</div>
      {tab === 'cards' ? <CardShelf /> : tab === 'theme' ? <ThemePanel /> : <Shelf key={tab} type={tab} />}
    </Screen>
  );
}
function CardShelf() {
  const { db, customCards, deleteCard, exportPack, userDecks, saveDeck, say } = useApp();
  const [open, setOpen] = useState<string | null>(null), [asking, setAsking] = useState(false), [draft] = useState(loadDraft);
  const card = customCards.find((c) => c.id === open), uses = open ? userDecks.filter((d) => d.cards[open]).length : 0;
  const plan = useMemo(() => deckFromCards(customCards, db), [customCards, db]);
  const battle = (): void => {
    if (!plan) { say('先做一張效果完成的卡'); return; }
    const pick = <T,>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)] as T, foe = pick(PRESET_DECKS);
    useBattle.getState().start({ seed: Math.floor(Math.random() * 1e9), terrain: DEFAULT_TERRAIN, decks: [{ hq: plan.hq, cards: plan.cards }, { hq: foe.hq, cards: foe.cards }] }, { mode: 'training', names: [plan.name, foe.name], seats: ['human', 'easy'], startedAt: Date.now() });
  };
  const image = async (c: CardDef): Promise<void> => { try { download(`${safeName(c.name)}.png`, await cardImage(c, db)); } catch (e) { say(errorText(e)); } };
  return (
    <>
      <div className="row big"><button type="button" className="primary" onClick={() => go('workshop', 'new')}>畫一張新卡</button>
        {draft && <button type="button" onClick={() => go('workshop', 'draft')}>接著做「{draft.name || '還沒取名的卡'}」</button>}
        {plan && <><button type="button" onClick={battle}>用我的卡開打</button><button type="button" className="quiet" onClick={() => { void saveDeck(plan).then(() => go('deck-edit', plan.id)); }}>用我的卡組一副牌</button></>}</div>
      {customCards.length === 0 && <p className="empty">這裡還沒有卡。畫一張試試看，或從圖鑑挑一張內建卡來改。</p>}
      <div className="card-grid">{[...customCards].reverse().map((c) => <button type="button" key={c.id} className="pool-card" aria-label={c.name} onClick={() => { setOpen(c.id); setAsking(false); }}><CardView card={c} db={db} size="md" /></button>)}</div>
      {card && <Dialog title={card.name} onClose={() => setOpen(null)}>
        <div className="card-actions"><CardView card={card} db={db} size="lg" />
          <div className="lab"><button type="button" className="primary" onClick={() => go('workshop', `card-${card.id}`)}>修改</button>
            <button type="button" onClick={() => go('workshop', `copy-${card.id}`)}>複製一張來改</button>
            <button type="button" onClick={() => void image(card)}>存成圖片</button>
            <button type="button" onClick={() => download(`${safeName(card.name)}.json`, new Blob([exportPack(card.name, [card])], { type: 'application/json' }))}>匯出這張（含聲音和特效）</button>
            <button type="button" className={asking ? 'danger' : 'quiet'} onClick={() => { if (!asking) { setAsking(true); return; } void deleteCard(card.id).then(() => setOpen(null)); }}>{asking ? (uses ? `有 ${uses} 副牌組用到，確定刪除` : '確定刪除') : '刪除'}</button></div></div>
      </Dialog>}
    </>
  );
}
function Shelf({ type }: { type: LabType }) {
  const { items, theme, remove } = useLibrary(), { customCards, say, db } = useApp();
  const [edit, setEdit] = useState<ItemOf<LabType> | 'new' | null>(null), [asking, setAsking] = useState<string | null>(null), [show, setShow] = useState<{ id: string; tick: number } | null>(null);
  const playing = useSyncExternalStore(onTrack, nowPlaying), file = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false), [errors, setErrors] = useState<string[]>([]);
  useEffect(() => () => setMusic(null), []);
  const upload = async (kind: 'music' | 'image', files: File[]): Promise<void> => { setBusy(true); setErrors([]); const r = await uploadFiles(kind, files); setBusy(false); setErrors(r.errors); if (r.ids.length) say(`上傳了 ${r.ids.length} 個，到「套用到遊戲」選要用在哪裡`); };
  const list = listItems(items, type) as Array<ItemOf<LabType>>;
  if (edit) return <section className="theme-block"><h2>{edit === 'new' ? `做一個${LAB_NAMES[type]}` : `修改「${edit.name}」`}</h2><Editor type={type} item={edit === 'new' ? null : edit} onDone={(id) => { setEdit(null); if (id) say('存好了'); }} /></section>;
  const uses = (id: string): number => customCards.filter((c) => cardRefs(c).includes(id)).length + (themeRefs(theme).includes(id) ? 1 : 0);
  return (
    <>
      <div className="row big"><button type="button" className="primary" onClick={() => setEdit('new')}>做一個新的{LAB_NAMES[type]}</button>
        {(type === 'music' || type === 'image') && <><button type="button" disabled={busy} onClick={() => file.current?.click()}>{busy ? '上傳中…' : type === 'music' ? '一次上傳多首' : '一次上傳多張'}</button>
          <input ref={file} type="file" hidden multiple accept={type === 'music' ? 'audio/*,.mp3,.wav,.ogg,.m4a' : 'image/*'} aria-label={type === 'music' ? '選多個音樂檔' : '選多張圖片'} onChange={(e) => { const f = [...(e.target.files ?? [])]; e.target.value = ''; if (f.length) void upload(type, f); }} /></>}</div>
      {errors.map((t) => <p key={t} className="warn" role="alert">{t}</p>)}
      {list.length === 0 && <p className="empty">這裡還沒有{LAB_NAMES[type]}。</p>}
      <ul className="list">{list.map((i) => (
        <li key={i.id}>{i.type === 'image' && <img className="thumb" src={i.image.src} alt="" />}<div><b>{i.name}</b>{isBuiltin(i.id) && <span className="tag">內建</span>}
          {i.type === 'fx' && show?.id === i.id && <FxStage fx={i.fx} tick={show.tick} height={130} />}
          {i.type === 'style' && show?.id === i.id && <CardView card={db.get('de_mg')} db={db} size="sm" style={i.style} />}</div>
          <div className="row">
            {i.type === 'music' && <button type="button" onClick={() => setMusic(playing === i.music ? null : i.music)}>{playing === i.music ? '停止' : '聽聽看'}</button>}
            {i.type === 'sound' && <button type="button" onClick={() => playRef(i.id)}>聽聽看</button>}
            {(i.type === 'fx' || i.type === 'style') && <button type="button" onClick={() => setShow({ id: i.id, tick: (show?.id === i.id ? show.tick : 0) + 1 })}>看看</button>}
            {!isBuiltin(i.id) && <><button type="button" onClick={() => setEdit(getItem(type, i.id) ?? i)}>修改</button>
              <button type="button" className={asking === i.id ? 'danger' : 'quiet'} onClick={() => { if (asking !== i.id) { setAsking(i.id); return; } setAsking(null); void remove(i.id); }}>{asking === i.id ? (uses(i.id) ? `有 ${uses(i.id)} 個地方用到，確定刪除` : '確定刪除') : '刪除'}</button></>}
          </div></li>
      ))}</ul>
    </>
  );
}
