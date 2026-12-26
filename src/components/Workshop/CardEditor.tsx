import { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../app/store';
import { CARD_TYPES, isUnitType, KEYWORD_IDS, RARITIES, type CardDef, type CardLook, type CardType, type KeywordId, type LookSlot, type Rarity } from '../../cards/Card';
import { validateCard } from '../../cards/CardValidator';
import { suggestCost, tidyCard } from '../../cards/effectForm';
import { RARITY_NAMES, TYPE_NAMES } from '../../cards/labels';
import { copyLimit } from '../../deck/DeckValidator';
import { keywordInfo } from '../../engine/keywords';
import { nations } from '../../nations/NationRegistry';
import { CardView } from '../Card/CardView';
import { DrawPad } from './DrawPad';
import { clearDraft, saveDraft } from './draft';
import { EffectBuilder } from './EffectBuilder';
import { Chips, errorText, Select, Stepper } from './fields';
import { MediaPicker } from './pickers';

export const PAD_W = 640, PAD_H = 448;
const STEPS = [['draw', '畫圖'], ['stats', '數值'], ['effect', '效果'], ['style', '樣式'], ['media', '聲音特效']] as const;
type Step = (typeof STEPS)[number][0];
const slotNames = (unit: boolean): ReadonlyArray<readonly [LookSlot, string]> => (unit ? [['enter', '出場'], ['attack', '攻擊'], ['death', '被擊毀']] : [['enter', '打出']]);

export function CardEditor({ start, onDone }: { start: CardDef; onDone(id: string | null): void }) {
  const { db, saveCard, say } = useApp();
  const [card, setCard] = useState(start), [step, setStep] = useState<Step>('draw'), [error, setError] = useState<string[]>([]);
  const change = (c: CardDef): void => { const t = tidyCard(c); setCard(t); setError([]); };
  const set = (v: Partial<CardDef>): void => change({ ...card, ...v });
  // 畫到一半關掉也不會不見
  useEffect(() => { if (card === start) return; const t = setTimeout(() => saveDraft(card), 400); return () => clearTimeout(t); }, [card, start]);
  const setLook = (v: Partial<CardLook>): void => set({ look: { ...card.look, ...v } });
  const setSlot = (kind: 'sounds' | 'fx', slot: LookSlot, ref: string | undefined): void => { const m = { ...card.look?.[kind] }; if (ref) m[slot] = ref; else delete m[slot]; setLook({ [kind]: m }); };
  const unit = isUnitType(card.type), cost = suggestCost(card);
  const preview = useMemo(() => (card.name ? card : { ...card, name: '還沒取名字' }), [card]);
  const save = async (): Promise<void> => {
    const { pendingText: _, ...rest } = card;
    const final: CardDef = tidyCard({ ...rest, name: card.name.trim(), status: 'EFFECT_IMPLEMENTED' });
    const why = [...(final.name ? [] : ['先幫卡牌取個名字']), ...(!unit && !final.effects?.length ? [`${TYPE_NAMES[card.type]}卡至少要有一個效果`] : [])];
    const bad = why.length ? why : validateCard(final, db);
    if (bad.length) { setError(bad); if (!final.name) setStep('stats'); else if (why.length) setStep('effect'); return; }
    try { await saveCard(final); clearDraft(); say(`「${final.name}」存好了`); void navigator.storage?.persist?.(); onDone(final.id); } catch (e) { setError([errorText(e)]); }
  };
  return (
    <div className="card-studio">
      <aside className="studio-side">
        <CardView card={preview} db={db} size="lg" />
        {error.length > 0 && <div className="warn" role="alert">{error.map((e) => <p key={e}>{e}</p>)}</div>}
        <div className="row"><button type="button" className="primary" onClick={() => void save()}>存成卡牌</button><button type="button" className="quiet" onClick={() => { clearDraft(); onDone(null); }}>不存</button></div>
      </aside>
      <div className="studio-main">
        <div className="tabs" role="tablist" aria-label="製卡步驟">{STEPS.map(([id, name]) => <button type="button" role="tab" key={id} aria-selected={step === id} onClick={() => setStep(id)}>{name}</button>)}</div>
        {/* 畫板一直留著，換到別的步驟再回來還能復原 */}
        <div hidden={step !== 'draw'}><DrawPad label="在這裡畫卡牌的圖" width={PAD_W} height={PAD_H} initial={start.art} onChange={(art) => setCard((c) => { const { art: _, ...rest } = c; return art ? { ...rest, art } : rest; })} /></div>
        {step === 'stats' && <div className="lab">
          <label className="select"><span>名稱</span><input value={card.name} maxLength={20} placeholder="例如：噴火暴龍坦克" onChange={(e) => set({ name: e.target.value })} /></label>
          <Chips<CardType> label="種類" value={[card.type]} options={CARD_TYPES.map((t) => [t, TYPE_NAMES[t]] as const)} onChange={(type) => set({ type })} />
          <div className="form-grid">
            <Select<string> label="國家" value={card.nation} options={nations.all().map((n) => [n.id, n.name] as const)} onChange={(nation) => set({ nation })} />
            <Select<Rarity> label="稀有度" value={card.rarity} options={RARITIES.map((r) => [r, `${RARITY_NAMES[r]}，最多放 ${copyLimit({ ...card, rarity: r })} 張`] as const)} onChange={(rarity) => set({ rarity })} />
            <Stepper label="費用" value={card.cost} min={0} max={12} onChange={(c) => set({ cost: c })} />
            {unit && <><Stepper label="攻擊" value={card.attack ?? 0} min={0} max={99} onChange={(attack) => set({ attack })} /><Stepper label="防禦" value={card.defense ?? 1} min={1} max={99} onChange={(defense) => set({ defense })} /><Stepper label="行動費" value={card.opCost ?? 1} min={0} max={12} onChange={(opCost) => set({ opCost })} /></>}
          </div>
          {cost !== null && <p className="muted">這樣的單位，內建卡大約是 {cost} 費。效果只算個大概，要不要照著訂由你決定。{cost !== card.cost && cost <= 12 && <> <button type="button" className="link" onClick={() => set({ cost })}>改成 {cost} 費</button></>}</p>}
          {unit && <Keywords card={card} onChange={(keywords) => set({ keywords })} />}
          <label className="select"><span>小故事（可以不寫）</span><textarea rows={3} maxLength={400} value={card.flavor ?? ''} onChange={(e) => set({ flavor: e.target.value })} /></label>
        </div>}
        {step === 'effect' && <EffectBuilder card={card} onChange={change} />}
        {step === 'style' && <div className="lab">
          <MediaPicker type="style" label="卡面樣式" value={card.look?.style} sample={preview} allowNone={false} onChange={(style) => { const { style: _, ...rest } = card.look ?? {}; set({ look: style ? { ...rest, style } : rest }); }} />
          <p className="muted">選「預設」會跟著「套用到遊戲」裡設定的樣式。</p>
        </div>}
        {step === 'media' && <div className="lab">{slotNames(unit).map(([slot, name]) => (
          <fieldset key={slot} className="effect"><legend>{name}的時候</legend>
            <MediaPicker type="sound" label="音效" value={card.look?.sounds?.[slot]} onChange={(r) => setSlot('sounds', slot, r)} />
            <MediaPicker type="fx" label="特效" value={card.look?.fx?.[slot]} onChange={(r) => setSlot('fx', slot, r)} />
          </fieldset>
        ))}</div>}
      </div>
    </div>
  );
}
function Keywords({ card, onChange }: { card: CardDef; onChange(k: NonNullable<CardDef['keywords']>): void }) {
  const kw = card.keywords ?? {}, usable = KEYWORD_IDS.filter((k) => k !== 'airborne' || card.type === 'infantry' || card.type === 'tank');
  const toggle = (k: KeywordId): void => { const { [k]: old, ...rest } = kw; onChange(old ? rest : { ...rest, [k]: 1 }); };
  return (
    <>
      <Chips<KeywordId> label="能力" value={usable.filter((k) => kw[k])} options={usable.map((k) => [k, keywordInfo(k).name] as const)} onChange={toggle} />
      {usable.filter((k) => kw[k]).map((k) => <div key={k} className="row"><p className="muted"><b>{keywordInfo(k).name}</b>　{keywordInfo(k).text.replace('N', String(kw[k]))}</p>{keywordInfo(k).hasValue && <Stepper label={keywordInfo(k).name} value={kw[k] ?? 1} min={1} max={9} onChange={(v) => onChange({ ...kw, [k]: v })} />}</div>)}
    </>
  );
}
