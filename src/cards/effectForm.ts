import {
  ACTIONS, isUnitType, type ActionName, type CardDef, type CardType, type Condition, type CounterRequirement, type EffectAction, type EffectDef, type EffectTarget, type KeywordId, type TargetRequirement, type Trigger,
} from './Card';
import { getHandler } from '../effects/EffectRegistry';

/**
 * 製卡表單的規則：哪個時機能選哪些動作、動作能指到誰，以及選了之後的合法預設值。
 * 介面照這裡列出的選項畫，所以選出來的卡一定通得過 CardValidator。
 */
export const TRIGGER_NAMES: Record<Trigger, string> = {
  ON_PLAY: '打出時', ON_DEPLOY: '部署時', ON_ATTACK: '攻擊時', ON_DEFEND: '被攻擊時', ON_DEATH: '被擊毀時', ON_MOVE: '移動時', ON_DAMAGE: '受到傷害時',
  ON_TURN_START: '回合開始時', ON_TURN_END: '回合結束時', ON_ORDER_PLAYED: '有人打出指令時', ON_UNIT_DESTROYED: '有單位被擊毀時', ON_FRONTLINE_CAPTURE: '前線被佔領時',
  ON_COUNTER: '反制翻開時', PASSIVE: '在場時一直有效', DELAYED: '過幾個回合後',
};
export const ACTION_NAMES: Record<ActionName, string> = {
  DAMAGE: '造成傷害', HEAL: '回復防禦', BUFF: '變強', DEBUFF: '變弱', DRAW: '抽牌', DISCARD: '棄牌', DESTROY: '擊毀', SUMMON: '叫出單位', TRANSFORM: '變身', RETURN_TO_HAND: '回到手牌',
  ADD_KREDIT: '多給補給', REDUCE_COST: '卡牌變便宜', COPY: '複製到手牌', RANDOM_EFFECT: '隨機發生一種', SET_KEYWORD: '獲得能力', REMOVE_KEYWORD: '失去能力', READY: '可以再行動', SUPPRESS: '壓制（暫時不能行動）', RETREAT: '後撤到支援線', CANCEL: '取消這次行動',
};
const UNIT_TRIGGERS: Trigger[] = ['ON_DEPLOY', 'ON_ATTACK', 'ON_DEFEND', 'ON_DEATH', 'ON_MOVE', 'ON_DAMAGE', 'ON_TURN_START', 'ON_TURN_END', 'ON_ORDER_PLAYED', 'ON_UNIT_DESTROYED', 'ON_FRONTLINE_CAPTURE', 'PASSIVE', 'DELAYED'];
export const triggersFor = (t: CardType): Trigger[] => (t === 'order' ? ['ON_PLAY', 'DELAYED'] : t === 'countermeasure' ? ['ON_COUNTER'] : UNIT_TRIGGERS);
/** 這些時機要問「誰的」 */
export const SCOPED: readonly Trigger[] = ['ON_TURN_START', 'ON_TURN_END', 'ON_ORDER_PLAYED', 'ON_UNIT_DESTROYED', 'ON_FRONTLINE_CAPTURE'];
const EVENT_UNIT: readonly Trigger[] = ['ON_ATTACK', 'ON_DEFEND', 'ON_DEATH', 'ON_MOVE', 'ON_DAMAGE', 'ON_UNIT_DESTROYED', 'ON_FRONTLINE_CAPTURE', 'ON_COUNTER'];

export interface FormSpot { card: Pick<CardDef, 'type' | 'counter'>; trigger: Trigger; depth?: number }
export function actionsFor(spot: FormSpot): ActionName[] {
  const { card, trigger, depth = 0 } = spot;
  if (trigger === 'PASSIVE') return ['BUFF', 'REDUCE_COST'];
  return ACTIONS.filter((a) => (a === 'CANCEL' ? trigger === 'ON_COUNTER' && (card.counter?.on === 'ATTACK' || card.counter?.on === 'ORDER') : (a !== 'RANDOM_EFFECT' || depth === 0)
    // 一定要有目標、但這個時機沒有目標可以指的動作不列出來
    && (!getHandler(a).required.includes('target') || targetKinds(a, spot).length > 0)));
}
export function targetKinds(action: ActionName, { card, trigger }: FormSpot): EffectTarget['kind'][] {
  return (getHandler(action).targets ?? []).filter((k) =>
    trigger === 'PASSIVE' ? k === 'all' || (k === 'adjacent' && action === 'BUFF')
      : k === 'adjacent' ? isUnitType(card.type) && trigger !== 'DELAYED' && trigger !== 'ON_DEATH'
      : k === 'chosen' ? trigger === 'ON_PLAY' || trigger === 'ON_DEPLOY'
        : k === 'self' ? isUnitType(card.type) && trigger !== 'DELAYED'
          : k === 'eventSource' || k === 'eventTarget' ? EVENT_UNIT.includes(trigger) && !(k === 'eventTarget' && card.type === 'countermeasure') : true);
}
const HELPS: readonly ActionName[] = ['HEAL', 'BUFF', 'SET_KEYWORD', 'READY', 'COPY'];
export function makeTarget(kind: EffectTarget['kind'], action: ActionName): EffectTarget {
  const side = HELPS.includes(action) ? 'friendly' : 'enemy';
  return kind === 'hq' || kind === 'all' ? { kind, side } : kind === 'random' ? { kind, side, count: 1 } : { kind };
}
/** 一個動作的合法預設值 */
export function makeAction(action: ActionName, spot: FormSpot, summon = 'tk_res'): EffectAction {
  const a: EffectAction = { action }, need = getHandler(action).required, kinds = targetKinds(action, spot);
  const passive = spot.trigger === 'PASSIVE';
  if (need.includes('target') || (passive && action === 'REDUCE_COST')) {
    const kind = (['chosen', 'eventSource', 'random', 'all', 'self', 'adjacent'] as const).find((k) => kinds.includes(k)) ?? kinds[0];
    if (kind) a.target = makeTarget(kind, action);
  }
  if (passive && action === 'REDUCE_COST') a.target = { kind: 'all', side: 'friendly' };
  if (need.includes('amount')) a.amount = action === 'DAMAGE' || action === 'HEAL' ? 2 : 1;
  if (need.includes('attack')) a.attack = 1;
  if (need.includes('defense')) a.defense = passive || action === 'DEBUFF' ? 0 : 1;
  if (need.includes('count')) a.count = 1;
  if (need.includes('side')) a.side = 'enemy';
  if (need.includes('keyword')) a.keyword = action === 'REMOVE_KEYWORD' ? 'guard' : 'blitz';
  if (need.includes('cardId')) a.cardId = summon;
  if (need.includes('options')) a.options = [[makeAction('DRAW', { ...spot, depth: 1 })], [makeAction('ADD_KREDIT', { ...spot, depth: 1 })]];
  return a;
}
/** 換時機或換卡種之後，把不合用的動作和目標換成合用的，其他設定留著 */
export function fitAction(a: EffectAction, spot: FormSpot): EffectAction {
  if (!actionsFor(spot).includes(a.action)) return makeAction(actionsFor(spot)[0] as ActionName, spot);
  const out = { ...a };
  if (a.options) out.options = a.options.map((o) => o.map((x) => fitAction(x, { ...spot, depth: (spot.depth ?? 0) + 1 })));
  if (a.target && !targetKinds(a.action, spot).includes(a.target.kind)) { const t = makeAction(a.action, spot).target; if (t) out.target = t; else delete out.target; }
  if (spot.trigger === 'PASSIVE') {
    if (a.action === 'BUFF') { out.defense = 0; delete out.duration; if (out.target?.kind === 'all') out.target = { ...out.target, side: 'friendly' }; if (!out.attack) out.attack = 1; }
    if (a.action === 'REDUCE_COST') { delete out.scope; out.target = a.target?.kind === 'all' ? a.target : { kind: 'all', side: 'friendly' }; }
  } else if (a.action === 'REDUCE_COST') { delete out.target; }
  return out;
}
export function fitEffect(e: EffectDef, card: FormSpot['card']): EffectDef {
  const list = triggersFor(card.type), trigger = list.includes(e.trigger) ? e.trigger : (list[0] as Trigger);
  const out: EffectDef = { ...e, trigger, actions: e.actions.map((a) => fitAction(a, { card, trigger })) };
  if (trigger === 'DELAYED') out.delay = e.delay ?? 1; else delete out.delay;
  if (!SCOPED.includes(trigger)) delete out.scope;
  return out;
}
export const makeEffect = (card: FormSpot['card'], action: ActionName = 'DAMAGE'): EffectDef => {
  const trigger = triggersFor(card.type)[0] as Trigger;
  return { trigger, actions: [makeAction(action, { card, trigger })] };
};
const uses = (a: EffectAction, kind: EffectTarget['kind']): boolean => a.target?.kind === kind || (a.options ?? []).flat().some((x) => uses(x, kind));
export const needsChoice = (effects: EffectDef[] | undefined): boolean => (effects ?? []).some((e) => e.actions.some((a) => uses(a, 'chosen')));
/** 要玩家選目標的卡補上 target，不用選的拿掉；存檔前和每次修改後都會整理 */
export function tidyCard(c: CardDef): CardDef {
  const out: CardDef = { ...c };
  if (!isUnitType(c.type)) for (const f of ['opCost', 'attack', 'defense', 'keywords'] as const) delete out[f];
  else {
    out.opCost ??= 1; out.attack ??= 2; out.defense ??= 2;
    const kw = Object.fromEntries(Object.entries(c.keywords ?? {}).filter(([k, v]) => v && (k !== 'airborne' || c.type === 'infantry' || c.type === 'tank')));
    if (Object.keys(kw).length) out.keywords = kw; else delete out.keywords;
  }
  if (c.type === 'countermeasure') out.counter ??= { on: 'ATTACK' }; else delete out.counter;
  if (c.effects?.length) out.effects = c.effects.map((e) => fitEffect(e, out)); else delete out.effects;
  if (needsChoice(out.effects)) out.target ??= defaultRequirement(out.effects as EffectDef[]); else delete out.target;
  if (out.look) {
    const l = { ...out.look };
    for (const k of ['sounds', 'fx'] as const) if (l[k] && Object.keys(l[k]).length === 0) delete l[k];
    if (l.style === undefined) delete l.style;
    if (Object.keys(l).length) out.look = l; else delete out.look;
  }
  if (!out.flavor?.trim()) delete out.flavor;
  if (!out.art) delete out.art;
  return out;
}
function defaultRequirement(effects: EffectDef[]): TargetRequirement {
  const first = effects.flatMap((e) => e.actions).flatMap((a) => [a, ...(a.options ?? []).flat()]).find((a) => a.target?.kind === 'chosen');
  return { side: first && HELPS.includes(first.action) ? 'friendly' : 'enemy' };
}
export const CONDITION_NAMES: Record<Condition['type'], string> = {
  CONTROLS_FRONT: '我控制前線', ENEMY_CONTROLS_FRONT: '敵人控制前線', FEWER_UNITS: '我的單位比較少', LOWER_HQ: '我的總部防禦比較低', HQ_AT_MOST: '我的總部防禦不超過', FRIENDLY_UNITS_AT_LEAST: '我的單位至少有', MAX_KREDIT_AT_LEAST: '我的補給上限至少', HAND_AT_MOST: '我的手牌不超過',
};
export const COUNTER_NAMES: Record<CounterRequirement['on'], string> = { ATTACK: '敵人攻擊', ORDER: '敵人打出指令', DEPLOY: '敵人部署單位', MOVE: '敵人移動到前線' };

/** 點一下就加上的現成效果 */
export interface Recipe { name: string; for: 'unit' | 'order' | 'countermeasure'; effect: EffectDef; target?: TargetRequirement; counter?: CounterRequirement }
const chosen = { kind: 'chosen' } as const, self = { kind: 'self' } as const;
export const RECIPES: Recipe[] = [
  { name: '出場時打一個敵人', for: 'unit', target: { side: 'enemy' }, effect: { trigger: 'ON_DEPLOY', actions: [{ action: 'DAMAGE', target: chosen, amount: 2 }] } },
  { name: '出場時抽牌', for: 'unit', effect: { trigger: 'ON_DEPLOY', actions: [{ action: 'DRAW', count: 1 }] } },
  { name: '出場時幫隊友變強', for: 'unit', target: { side: 'friendly', filter: { excludeSelf: true } }, effect: { trigger: 'ON_DEPLOY', actions: [{ action: 'BUFF', target: chosen, attack: 1, defense: 1 }] } },
  { name: '出場時叫來一個隊友', for: 'unit', effect: { trigger: 'ON_DEPLOY', actions: [{ action: 'SUMMON', cardId: 'tk_res', count: 1 }] } },
  { name: '被擊毀時大爆炸', for: 'unit', effect: { trigger: 'ON_DEATH', actions: [{ action: 'DAMAGE', target: { kind: 'all', side: 'enemy' }, amount: 1 }] } },
  { name: '每次攻擊都變更強', for: 'unit', effect: { trigger: 'ON_ATTACK', actions: [{ action: 'BUFF', target: self, attack: 1, defense: 0 }] } },
  { name: '每回合修理總部', for: 'unit', effect: { trigger: 'ON_TURN_END', actions: [{ action: 'HEAL', target: { kind: 'hq', side: 'friendly' }, amount: 1 }] } },
  { name: '讓敵人暫時不能動', for: 'unit', target: { side: 'enemy' }, effect: { trigger: 'ON_DEPLOY', actions: [{ action: 'SUPPRESS', target: chosen }] } },
  { name: '旁邊的隊友攻擊加 1', for: 'unit', effect: { trigger: 'PASSIVE', actions: [{ action: 'BUFF', target: { kind: 'adjacent' }, attack: 1, defense: 0 }] } },
  { name: '在場時隊友攻擊加 1', for: 'unit', effect: { trigger: 'PASSIVE', actions: [{ action: 'BUFF', target: { kind: 'all', side: 'friendly', filter: { excludeSelf: true } }, attack: 1, defense: 0 }] } },
  { name: '打一個敵人', for: 'order', target: { side: 'enemy' }, effect: { trigger: 'ON_PLAY', actions: [{ action: 'DAMAGE', target: chosen, amount: 3 }] } },
  { name: '打全部敵人', for: 'order', effect: { trigger: 'ON_PLAY', actions: [{ action: 'DAMAGE', target: { kind: 'all', side: 'enemy' }, amount: 1 }] } },
  { name: '抽兩張牌', for: 'order', effect: { trigger: 'ON_PLAY', actions: [{ action: 'DRAW', count: 2 }] } },
  { name: '讓隊友變強', for: 'order', target: { side: 'friendly' }, effect: { trigger: 'ON_PLAY', actions: [{ action: 'BUFF', target: chosen, attack: 2, defense: 2 }] } },
  { name: '讓敵人暫時不能動', for: 'order', target: { side: 'enemy' }, effect: { trigger: 'ON_PLAY', actions: [{ action: 'SUPPRESS', target: chosen }] } },
  { name: '把敵人送回手牌', for: 'order', target: { side: 'enemy' }, effect: { trigger: 'ON_PLAY', actions: [{ action: 'RETURN_TO_HAND', target: chosen }] } },
  { name: '抽籤，隨便來一種', for: 'order', effect: { trigger: 'ON_PLAY', actions: [{ action: 'RANDOM_EFFECT', options: [[{ action: 'DRAW', count: 2 }], [{ action: 'DAMAGE', target: { kind: 'random', side: 'enemy', count: 1 }, amount: 4 }], [{ action: 'ADD_KREDIT', amount: 3 }]] }] } },
  { name: '擋下攻擊', for: 'countermeasure', counter: { on: 'ATTACK' }, effect: { trigger: 'ON_COUNTER', actions: [{ action: 'CANCEL' }] } },
  { name: '擋下指令', for: 'countermeasure', counter: { on: 'ORDER' }, effect: { trigger: 'ON_COUNTER', actions: [{ action: 'CANCEL' }] } },
  { name: '打剛部署的敵人', for: 'countermeasure', counter: { on: 'DEPLOY' }, effect: { trigger: 'ON_COUNTER', actions: [{ action: 'DAMAGE', target: { kind: 'eventSource' }, amount: 3 }] } },
  { name: '前線地雷', for: 'countermeasure', counter: { on: 'MOVE' }, effect: { trigger: 'ON_COUNTER', actions: [{ action: 'DAMAGE', target: { kind: 'eventSource' }, amount: 3 }] } },
];
export function applyRecipe(c: CardDef, r: Recipe): CardDef {
  // 蓋掉 target 和 counter 會影響已經有的效果，所以只在還沒有時才帶入
  const target = needsChoice(c.effects) ? c.target : r.target, counter = c.effects?.length ? c.counter : (r.counter ?? c.counter);
  const { target: _t, counter: _c, ...rest } = c;
  return tidyCard({ ...rest, ...(target ? { target } : {}), ...(counter ? { counter } : {}), effects: [...(c.effects ?? []), structuredClone(r.effect)] });
}

/** 參考費用：拿內建 112 張單位卡的數值和費用做線性迴歸得到的係數，四捨五入後平均只差 0.1 費。
 * 動員在規則版本 3 變強，它的係數照後備師重新估過。協力是缺點，內建卡還沒有用到，係數是估計值。 */
const KEYWORD_COST: Record<KeywordId, number> = { blitz: 0.4, fury: 0.63, guard: 0.09, armor: 0.13, smoke: 0.57, ambush: 0.23, airborne: 0.49, mobilize: 1.1, bond: 0.11, entrench: 0.16, coop: -0.3 };
const TYPE_COST: Partial<Record<CardType, number>> = { tank: 0.15, artillery: 0.83, fighter: 0.37, bomber: 0.58 };
export function suggestCost(c: CardDef): number | null {
  if (!isUnitType(c.type)) return null;
  const kw = Object.entries(c.keywords ?? {}).reduce((n, [k, v]) => n + (KEYWORD_COST[k as KeywordId] ?? 0) * (v ?? 0), 0);
  // 行動費越高的卡越弱，但內建卡是大單位才有高行動費，係數只在 1 到 3 之間可信
  return Math.max(0, Math.round(-0.94 + 0.62 * (c.attack ?? 0) + 0.45 * (c.defense ?? 0) + 0.41 * Math.min(3, c.opCost ?? 1) + kw + (TYPE_COST[c.type] ?? 0) + 0.67 * (c.effects?.length ?? 0)));
}
export const newCardId = (): string => `w_${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
export const blankCard = (): CardDef => ({ id: newCardId(), name: '', nation: 'germany', type: 'infantry', cost: 2, rarity: 'common', set: 'workshop', status: 'EFFECT_IMPLEMENTED', opCost: 1, attack: 2, defense: 2, look: { style: 'b_crayon' } });
