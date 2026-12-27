import { useState } from 'react';
import { useApp } from '../../app/store';
import { CARD_TYPES, isUnitType, KEYWORD_IDS, UNIT_TYPES, type ActionName, type CardDef, type CardType, type Condition, type EffectAction, type EffectDef, type EffectTarget, type KeywordId, type Side, type TargetFilter, type TargetRequirement, type Trigger } from '../../cards/Card';
import { ACTION_NAMES, actionsFor, applyRecipe, CONDITION_NAMES, COUNTER_NAMES, fitEffect, makeAction, makeEffect, makeTarget, RECIPES, SCOPED, targetKinds, triggersFor, TRIGGER_NAMES, type FormSpot } from '../../cards/effectForm';
import { TYPE_NAMES } from '../../cards/labels';
import { getHandler } from '../../effects/EffectRegistry';
import { keywordInfo } from '../../engine/keywords';
import { Chips, Select, Stepper } from './fields';

const KIND_NAMES: Record<EffectTarget['kind'], string> = { chosen: '我選的那個', self: '自己', eventSource: '引發的單位', eventTarget: '被攻擊的目標', adjacent: '旁邊的隊友', hq: '總部', all: '全部', random: '隨機幾個' };
const SIDES: ReadonlyArray<readonly [Side, string]> = [['enemy', '敵人'], ['friendly', '我方'], ['any', '雙方']];
const TWO: ReadonlyArray<readonly ['enemy' | 'friendly', string]> = [['enemy', '敵人'], ['friendly', '我方']];
const KEYWORDS = KEYWORD_IDS.map((k) => [k, keywordInfo(k).name] as const);

function FilterFields({ value, onChange }: { value: TargetFilter | undefined; onChange(f: TargetFilter | undefined): void }) {
  const f = value ?? {};
  const set = (v: Partial<Record<keyof TargetFilter, unknown>>): void => { const out = Object.fromEntries(Object.entries({ ...f, ...v }).filter(([, x]) => x !== undefined && x !== false && !(Array.isArray(x) && !x.length))) as TargetFilter; onChange(Object.keys(out).length ? out : undefined); };
  return (
    <details className="filter"><summary>只限某些單位{value ? '（已設定）' : ''}</summary>
      <Chips label="兵種" value={f.types ?? []} options={UNIT_TYPES.map((t) => [t, TYPE_NAMES[t]] as const)} onChange={(t) => set({ types: f.types?.includes(t) ? f.types.filter((x) => x !== t) : [...(f.types ?? []), t] })} />
      <div className="form-grid">
        <Select<'' | 'front' | 'support'> label="位置" value={f.line ?? ''} options={[['', '都可以'], ['front', '前線'], ['support', '支援線']]} onChange={(l) => set({ line: l || undefined })} />
        <Select<KeywordId | ''> label="有這個能力" value={f.keyword ?? ''} options={[['', '不限'], ...KEYWORDS]} onChange={(k) => set({ keyword: k || undefined })} />
        <Select<string> label="費用" value={f.maxCost === undefined ? '' : String(f.maxCost)} options={[['', '不限'], ...[1, 2, 3, 4, 5, 6].map((n) => [String(n), `${n} 以下`] as const)]} onChange={(v) => set({ maxCost: v ? Number(v) : undefined })} />
      </div>
      <div className="row"><button type="button" aria-pressed={f.damaged === true} onClick={() => set({ damaged: !f.damaged })}>受傷的</button><button type="button" aria-pressed={f.excludeSelf === true} onClick={() => set({ excludeSelf: !f.excludeSelf })}>不包含自己</button></div>
    </details>
  );
}
const withFilter = <T extends object>(t: T, filter: TargetFilter | undefined): T => { const { filter: _, ...rest } = t as T & { filter?: TargetFilter }; return { ...rest, ...(filter ? { filter } : {}) } as T; };

function ActionFields({ a, spot, onChange, onRemove }: { a: EffectAction; spot: FormSpot; onChange(a: EffectAction): void; onRemove: (() => void) | null }) {
  const db = useApp((s) => s.db), h = getHandler(a.action), has = (f: (typeof h.required)[number]): boolean => h.required.includes(f) || (h.optional ?? []).includes(f);
  const passive = spot.trigger === 'PASSIVE', kinds = targetKinds(a.action, spot), t = a.target;
  const set = (v: Partial<EffectAction>): void => onChange({ ...a, ...v });
  const units = db.all().filter((c) => isUnitType(c.type)).sort((x, y) => Number(y.token ?? false) - Number(x.token ?? false) || x.cost - y.cost);
  return (
    <div className="action">
      <div className="form-grid">
        <Select<ActionName> label="做什麼" value={a.action} options={actionsFor(spot).map((x) => [x, ACTION_NAMES[x]] as const)} onChange={(x) => onChange(makeAction(x, spot))} />
        {t && kinds.length > 1 && <Select label="對誰" value={t.kind} options={kinds.map((k) => [k, KIND_NAMES[k]] as const)} onChange={(k) => set({ target: makeTarget(k, a.action) })} />}
        {t?.kind === 'hq' && <Select label="哪邊的總部" value={t.side} options={TWO} onChange={(side) => set({ target: { ...t, side } })} />}
        {(t?.kind === 'all' || t?.kind === 'random') && !passive && <Select label="哪一邊" value={t.side} options={SIDES} onChange={(side) => set({ target: { ...t, side } })} />}
        {t?.kind === 'random' && <Stepper label="幾個" value={t.count} min={1} max={9} onChange={(count) => set({ target: { ...t, count } })} />}
        {has('cardType') && <Select<CardType | ''> label="哪種牌" value={a.cardType ?? ''} options={[['', '都可以'], ...CARD_TYPES.map((x) => [x, TYPE_NAMES[x]] as const)]} onChange={(cardType) => { const { cardType: _, ...rest } = a; onChange(cardType ? { ...rest, cardType } : rest); }} />}
        {has('side') && !t && <Select label="誰" value={a.side ?? 'friendly'} options={[['friendly', '我'], ['enemy', '對手']]} onChange={(side) => set({ side })} />}
        {has('amount') && <Stepper label="多少" value={a.amount ?? 1} min={1} max={99} onChange={(amount) => set({ amount })} />}
        {has('count') && <Stepper label="幾張／幾個" value={a.count ?? 1} min={1} max={9} onChange={(count) => set({ count })} />}
        {has('attack') && <Stepper label="攻擊" value={a.attack ?? 0} min={0} max={99} onChange={(attack) => set({ attack })} />}
        {has('defense') && !passive && a.duration !== 'turn' && <Stepper label="防禦" value={a.defense ?? 0} min={0} max={99} onChange={(defense) => set({ defense })} />}
        {a.action === 'DAMAGE' && <Stepper label="打幾次" value={a.repeat ?? 1} min={1} max={20} onChange={(repeat) => { const { repeat: _, ...rest } = a; onChange(repeat > 1 ? { ...rest, repeat } : rest); }} />}
        {has('keyword') && <Select<KeywordId> label="能力" value={a.keyword ?? 'blitz'} options={KEYWORDS} onChange={(keyword) => { const { value: _, ...rest } = a; onChange({ ...rest, keyword }); }} />}
        {has('value') && a.keyword && keywordInfo(a.keyword).hasValue && <Stepper label="能力數值" value={a.value ?? 1} min={1} max={9} onChange={(value) => set({ value })} />}
        {has('cardId') && <Select label="哪種單位" value={a.cardId ?? ''} options={units.map((c) => [c.id, `${c.name}（${c.attack}/${c.defense}）`] as const)} onChange={(cardId) => set({ cardId })} />}
        {has('scope') && !passive && <Select label="哪些手牌" value={a.scope ?? 'all'} options={[['all', '全部'], ['random', '隨機一張']]} onChange={(scope) => set({ scope })} />}
        {has('duration') && !passive && <Select<string> label="多久" value={a.duration ?? 'permanent'} options={[['permanent', '一直有效'], ['turn', '只有這回合（只能改攻擊）']]} onChange={(d) => { const { duration: _, ...rest } = a; onChange(d === 'turn' ? { ...rest, duration: 'turn', defense: 0 } : rest); }} />}
      </div>
      {(t?.kind === 'all' || t?.kind === 'random') && <FilterFields value={t.filter} onChange={(f) => set({ target: withFilter(t, f) })} />}
      {a.options && a.options.map((o, i) => (
        <fieldset key={i} className="option"><legend>第 {i + 1} 種可能</legend>
          <ActionList actions={o} spot={{ ...spot, depth: 1 }} onChange={(x) => set({ options: (a.options ?? []).map((y, k) => (k === i ? x : y)) })} />
          {(a.options ?? []).length > 2 && <button type="button" className="quiet" onClick={() => set({ options: (a.options ?? []).filter((_, k) => k !== i) })}>拿掉這種可能</button>}
        </fieldset>
      ))}
      {a.options && a.options.length < 6 && <button type="button" className="quiet" onClick={() => set({ options: [...(a.options ?? []), [makeAction('DRAW', { ...spot, depth: 1 })]] })}>加一種可能</button>}
      {onRemove && <button type="button" className="quiet" onClick={onRemove}>拿掉這個動作</button>}
    </div>
  );
}
function ActionList({ actions, spot, onChange }: { actions: EffectAction[]; spot: FormSpot; onChange(a: EffectAction[]): void }) {
  return (
    <>
      {actions.map((a, i) => <ActionFields key={i} a={a} spot={spot} onChange={(x) => onChange(actions.map((y, k) => (k === i ? x : y)))} onRemove={actions.length > 1 ? () => onChange(actions.filter((_, k) => k !== i)) : null} />)}
      {actions.length < 8 && <button type="button" className="quiet" onClick={() => onChange([...actions, makeAction(actionsFor(spot).includes('DRAW') ? 'DRAW' : (actionsFor(spot)[0] as ActionName), spot)])}>然後再做一件事</button>}
    </>
  );
}
const AMOUNTS: Record<Condition['type'], number> = { CONTROLS_FRONT: 0, ENEMY_CONTROLS_FRONT: 0, FEWER_UNITS: 0, LOWER_HQ: 0, HQ_AT_MOST: 10, FRIENDLY_UNITS_AT_LEAST: 3, MAX_KREDIT_AT_LEAST: 8, HAND_AT_MOST: 2 };
function EffectCard({ card, e, index, onChange, onRemove }: { card: CardDef; e: EffectDef; index: number; onChange(e: EffectDef): void; onRemove(): void }) {
  const drop = (k: keyof EffectDef): EffectDef => { const o = { ...e }; delete o[k]; return o; };
  const list = triggersFor(card.type);
  return (
    <fieldset className="effect"><legend>效果 {index + 1}</legend>
      <div className="form-grid">
        {list.length > 1 && <Select<Trigger> label="什麼時候" value={e.trigger} options={list.map((x) => [x, TRIGGER_NAMES[x]] as const)} onChange={(trigger) => onChange(fitEffect({ ...drop('scope'), trigger }, card))} />}
        {e.trigger === 'DELAYED' && <Stepper label="過幾個回合" value={e.delay ?? 1} min={1} max={20} onChange={(delay) => onChange({ ...e, delay })} />}
        {SCOPED.includes(e.trigger) && <Select<Side | ''> label="誰的" value={e.scope ?? ''} options={[['', '平常的'], ...SIDES]} onChange={(s) => onChange(s ? { ...e, scope: s } : drop('scope'))} />}
        {e.trigger !== 'PASSIVE' && <Select<Condition['type'] | ''> label="條件" value={e.condition?.type ?? ''} options={[['', '沒有條件'], ...Object.entries(CONDITION_NAMES) as Array<[Condition['type'], string]>]} onChange={(t) => onChange(t ? { ...e, condition: (AMOUNTS[t] === 0 ? { type: t } : { type: t, amount: AMOUNTS[t] }) as Condition } : drop('condition'))} />}
        {e.condition && 'amount' in e.condition && <Stepper label="條件的數字" value={e.condition.amount} min={0} max={40} onChange={(amount) => onChange({ ...e, condition: { ...e.condition, amount } as Condition })} />}
      </div>
      <ActionList actions={e.actions} spot={{ card, trigger: e.trigger }} onChange={(actions) => onChange({ ...e, actions })} />
      <div className="row">
        {isUnitType(card.type) && e.trigger !== 'PASSIVE' && e.trigger !== 'ON_DEPLOY' && <button type="button" aria-pressed={e.oncePerTurn === true} onClick={() => onChange(e.oncePerTurn ? drop('oncePerTurn') : { ...e, oncePerTurn: true })}>每回合只一次</button>}
        <button type="button" className="quiet" onClick={onRemove}>拿掉效果 {index + 1}</button>
      </div>
    </fieldset>
  );
}
/** 效果編輯：先給現成的，想細調再打開 */
export function EffectBuilder({ card, onChange }: { card: CardDef; onChange(c: CardDef): void }) {
  const [more, setMore] = useState(false), effects = card.effects ?? [], kind = isUnitType(card.type) ? 'unit' : card.type;
  const set = (list: EffectDef[]): void => { const { effects: _, ...rest } = card; onChange(list.length ? { ...rest, effects: list } : rest); };
  return (
    <div className="lab">
      {card.type === 'countermeasure' && card.counter && <div className="form-grid">
        <Select label="什麼時候翻開" value={card.counter.on} options={Object.entries(COUNTER_NAMES) as Array<[keyof typeof COUNTER_NAMES, string]>} onChange={(on) => onChange({ ...card, counter: { on } })} />
        {card.counter.on === 'ATTACK' && <Select<string> label="打誰的時候" value={card.counter.againstHq ? 'hq' : ''} options={[['', '打任何東西'], ['hq', '只有打總部']]} onChange={(v) => onChange({ ...card, counter: { on: 'ATTACK', ...(v ? { againstHq: true } : {}) } })} />}
      </div>}
      {effects.length < 8 && <fieldset className="choice"><legend>點一下就加上</legend><div className="row">{RECIPES.filter((r) => r.for === kind).map((r) => <button type="button" key={r.name} onClick={() => onChange(applyRecipe(card, r))}>{r.name}</button>)}<button type="button" className="quiet" onClick={() => { set([...effects, makeEffect(card)]); setMore(true); }}>從頭組一個</button></div></fieldset>}
      {card.target && <fieldset className="effect"><legend>要我選哪種目標</legend>
        <div className="row"><Select label="哪一邊" value={card.target.side} options={SIDES} onChange={(side: Side) => onChange({ ...card, target: { ...card.target, side } })} />
          <button type="button" aria-pressed={card.target.includeHq === true} onClick={() => { const { includeHq, ...t } = card.target ?? { side: 'enemy' as const }; onChange({ ...card, target: includeHq ? t : { ...t, includeHq: true } }); }}>也能選總部</button></div>
        <FilterFields value={card.target.filter} onChange={(f) => onChange({ ...card, target: withFilter<TargetRequirement>(card.target ?? { side: 'enemy' }, f) })} />
      </fieldset>}
      {effects.length > 0 && !more && <button type="button" onClick={() => setMore(true)}>細調這 {effects.length} 個效果</button>}
      {more && effects.map((e, i) => <EffectCard key={i} card={card} e={e} index={i} onChange={(x) => set(effects.map((y, k) => (k === i ? x : y)))} onRemove={() => set(effects.filter((_, k) => k !== i))} />)}
      {!more && effects.map((_, i) => <button type="button" key={i} className="quiet" onClick={() => set(effects.filter((_x, k) => k !== i))}>拿掉效果 {i + 1}</button>)}
    </div>
  );
}
