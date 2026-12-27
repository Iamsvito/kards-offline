import {
  ACTIONS, CARD_TYPES, RARITIES, STATUSES, TRIGGERS, UNIT_TYPES, isUnitType,
  type CardDef, type EffectAction, type EffectDef, type EffectTarget,
} from './Card';
import type { CardDatabase } from './CardDatabase';
import { findHandler } from '../effects/EffectRegistry';
import { isKeyword } from '../engine/keywords';
import { isImage, isMediaId, isMediaRef } from '../media/validate';
import { nations } from '../nations/NationRegistry';

type Raw = Record<string, unknown>;
const isObj = (x: unknown): x is Raw => typeof x === 'object' && x !== null && !Array.isArray(x);
const inList = (list: readonly string[], x: unknown): boolean => typeof x === 'string' && list.includes(x);
const isInt = (x: unknown, lo: number, hi = 999): boolean => Number.isInteger(x) && (x as number) >= lo && (x as number) <= hi;

const CARD_KEYS = ['id', 'name', 'nation', 'type', 'cost', 'rarity', 'set', 'status', 'opCost', 'attack', 'defense', 'keywords', 'target', 'effects', 'counter', 'token', 'flavor', 'pendingText', 'art', 'look'];
const TARGET_KINDS = ['chosen', 'self', 'eventSource', 'eventTarget', 'adjacent', 'hq', 'all', 'random'];
const PLAIN_CONDITIONS = ['CONTROLS_FRONT', 'ENEMY_CONTROLS_FRONT', 'FEWER_UNITS', 'LOWER_HQ'];
const CONDITIONS = [...PLAIN_CONDITIONS, 'HQ_AT_MOST', 'FRIENDLY_UNITS_AT_LEAST', 'MAX_KREDIT_AT_LEAST', 'HAND_AT_MOST'];
/** 這些觸發沒有「事件的單位」可以指 */
const NO_EVENT_UNIT = ['ON_PLAY', 'ON_DEPLOY', 'ON_TURN_START', 'ON_TURN_END', 'DELAYED', 'PASSIVE', 'ON_ORDER_PLAYED'];

class Checker {
  readonly errors: string[] = [];
  need(ok: boolean, msg: string): boolean { if (!ok) this.errors.push(msg); return ok; }
  unknownKeys(o: Raw, allowed: readonly string[], where: string): void {
    for (const k of Object.keys(o)) this.need(allowed.includes(k), `${where}有不認得的欄位「${k}」`);
  }
}
function checkFilter(k: Checker, f: unknown, where: string): void {
  if (f === undefined) return;
  if (!k.need(isObj(f), `${where}的 filter 格式不對`) || !isObj(f)) return;
  k.unknownKeys(f, ['types', 'nations', 'line', 'keyword', 'damaged', 'maxCost', 'excludeSelf'], `${where}的 filter `);
  if (f.types !== undefined) k.need(Array.isArray(f.types) && f.types.length > 0 && f.types.every((t) => inList(UNIT_TYPES, t)), `${where}的兵種條件不對`);
  if (f.nations !== undefined) k.need(Array.isArray(f.nations) && f.nations.every((n) => typeof n === 'string' && nations.has(n)), `${where}的國家條件不對`);
  if (f.line !== undefined) k.need(inList(['support', 'front'], f.line), `${where}的位置條件不對`);
  if (f.keyword !== undefined) k.need(typeof f.keyword === 'string' && isKeyword(f.keyword), `${where}的關鍵字條件不對`);
  if (f.maxCost !== undefined) k.need(isInt(f.maxCost, 0), `${where}的費用條件不對`);
}
function checkTarget(k: Checker, t: unknown, kinds: readonly string[], trigger: string, card: Raw, where: string): void {
  if (!k.need(isObj(t) && inList(TARGET_KINDS, t.kind), `${where}的目標格式不對`) || !isObj(t)) return;
  const kind = t.kind as EffectTarget['kind'];
  k.need(kinds.includes(kind), `${where}不能用目標「${kind}」`);
  if (kind === 'chosen') {
    k.need(card.target !== undefined, `${where}要選目標，但卡牌沒有設定 target`);
    k.need(trigger === 'ON_PLAY' || trigger === 'ON_DEPLOY', `${where}只有打出或部署時才能選目標`);
  }
  if (kind === 'self') k.need(isUnitType(card.type as CardDef['type']) && trigger !== 'DELAYED', `${where}不能指向自己`);
  if (kind === 'adjacent') k.need(isUnitType(card.type as CardDef['type']) && trigger !== 'DELAYED' && trigger !== 'ON_DEATH', `${where}這時候沒有相鄰的友軍`);
  if (kind === 'eventSource' || kind === 'eventTarget') k.need(!NO_EVENT_UNIT.includes(trigger), `${where}在這個時機沒有事件單位`);
  if (kind === 'hq') k.need(inList(['friendly', 'enemy'], t.side), `${where}的總部要寫 friendly 或 enemy`);
  if (kind === 'all' || kind === 'random') { k.need(inList(['friendly', 'enemy', 'any'], t.side), `${where}的陣營不對`); checkFilter(k, t.filter, where); }
  if (kind === 'random') k.need(isInt(t.count, 1, 9), `${where}的隨機數量不對`);
}
function checkAction(k: Checker, a: unknown, trigger: string, card: Raw, where: string, db: CardDatabase | null, depth: number): void {
  if (!k.need(isObj(a) && inList(ACTIONS, a.action), `${where}的動作不認得`) || !isObj(a)) return;
  const h = findHandler(a.action as string);
  if (!k.need(h !== undefined, `${where}的動作沒有登記`) || !h) return;
  const allowed = [...h.required, ...(h.optional ?? [])];
  k.unknownKeys(a, ['action', ...allowed], where);
  for (const f of h.required) k.need(a[f] !== undefined, `${where}（${a.action as string}）缺少「${f}」`);
  for (const f of ['amount', 'repeat', 'value'] as const) if (a[f] !== undefined) k.need(isInt(a[f], 1), `${where}的 ${f} 要是正整數`);
  if (a.count !== undefined) k.need(isInt(a.count, 1, 40), `${where}的 count 要是 1 到 40`);
  if (a.repeat !== undefined) k.need(isInt(a.repeat, 1, 20), `${where}最多重複 20 次`);
  for (const f of ['attack', 'defense'] as const) if (a[f] !== undefined) k.need(isInt(a[f], 0), `${where}的 ${f} 不能是負數`);
  if (a.duration !== undefined) k.need(a.duration === 'permanent' || (a.duration === 'turn' && a.defense === 0), `${where}的本回合加成只能改攻擊`);
  if (a.side !== undefined) k.need(inList(['friendly', 'enemy'], a.side), `${where}的 side 不對`);
  if (a.scope !== undefined) k.need(inList(['all', 'random'], a.scope), `${where}的 scope 不對`);
  if (a.keyword !== undefined) k.need(typeof a.keyword === 'string' && isKeyword(a.keyword), `${where}的關鍵字不認得`);
  if (a.cardType !== undefined) k.need(inList(CARD_TYPES, a.cardType), `${where}的卡牌種類不對`);
  if (a.cardId !== undefined && db) { const c = db.find(String(a.cardId)); k.need(c !== undefined && isUnitType(c.type), `${where}指到不存在的單位卡「${String(a.cardId)}」`); }
  if (a.target !== undefined && h.targets) checkTarget(k, a.target, h.targets, trigger, card, where);
  if (trigger === 'PASSIVE') {
    k.need(h.passive === true, `${where}不能當在場效果`);
    if (a.action === 'BUFF') k.need(a.defense === 0 && isObj(a.target) && (a.target.kind === 'adjacent' || (a.target.kind === 'all' && a.target.side === 'friendly')), `${where}的在場加成只支援友方攻擊力`);
  }
  if (a.action === 'CANCEL') k.need(trigger === 'ON_COUNTER' && isObj(card.counter) && (card.counter.on === 'ATTACK' || card.counter.on === 'ORDER'), `${where}只有對付攻擊或指令的反制能取消行動`);
  if (a.options !== undefined) {
    k.need(depth < 3, `${where}的隨機效果包太多層`);
    if (k.need(Array.isArray(a.options) && a.options.length >= 2, `${where}至少要兩個選項`) && depth < 3)
      (a.options as unknown[]).forEach((o, i) => {
        if (k.need(Array.isArray(o) && o.length > 0, `${where}選項 ${i + 1} 是空的`)) (o as unknown[]).forEach((x) => checkAction(k, x, trigger, card, `${where}選項 ${i + 1}`, db, depth + 1));
      });
  }
}
function checkEffect(k: Checker, e: unknown, i: number, card: Raw, db: CardDatabase | null): void {
  const where = `效果 ${i + 1} `;
  if (!k.need(isObj(e) && inList(TRIGGERS, e.trigger), `${where}的觸發時機不認得`) || !isObj(e)) return;
  k.unknownKeys(e, ['trigger', 'actions', 'scope', 'condition', 'oncePerTurn', 'priority', 'delay'], where);
  const trig = e.trigger as EffectDef['trigger'], type = card.type as CardDef['type'];
  if (type === 'order') k.need(trig === 'ON_PLAY' || trig === 'DELAYED', `${where}：指令只能用 ON_PLAY 或 DELAYED`);
  else if (type === 'countermeasure') k.need(trig === 'ON_COUNTER', `${where}：反制只能用 ON_COUNTER`);
  else k.need(trig !== 'ON_PLAY' && trig !== 'ON_COUNTER', `${where}：單位不能用 ${trig}`);
  if (trig === 'DELAYED') k.need(isInt(e.delay, 1, 20), `${where}要寫 delay（1 到 20）`);
  if (e.scope !== undefined) k.need(inList(['friendly', 'enemy', 'any'], e.scope), `${where}的 scope 不對`);
  if (e.priority !== undefined) k.need(Number.isInteger(e.priority), `${where}的 priority 要是整數`);
  if (e.condition !== undefined) {
    const c = e.condition;
    if (k.need(isObj(c) && inList(CONDITIONS, c.type), `${where}的條件不認得`) && isObj(c) && !PLAIN_CONDITIONS.includes(c.type as string)) k.need(isInt(c.amount, 0), `${where}的條件要有 amount`);
  }
  if (k.need(Array.isArray(e.actions) && e.actions.length > 0 && e.actions.length <= 8, `${where}要有 1 到 8 個動作`))
    (e.actions as EffectAction[]).forEach((a) => checkAction(k, a, trig, card, where, db, 0));
}

/** 檢查一張卡的資料。db 給了才會檢查「部署哪張卡」這類引用。回傳錯誤清單，空的代表合法。 */
export function validateCard(raw: unknown, db: CardDatabase | null = null): string[] {
  const k = new Checker();
  if (!isObj(raw)) return ['卡牌資料不是物件'];
  k.unknownKeys(raw, CARD_KEYS, '卡牌');
  k.need(typeof raw.id === 'string' && /^[a-z0-9_]{2,40}$/.test(raw.id), '代號只能用小寫英文、數字和底線，2 到 40 個字');
  k.need(typeof raw.name === 'string' && raw.name.trim().length > 0 && raw.name.length <= 20, '名稱要有 1 到 20 個字');
  k.need(typeof raw.nation === 'string' && nations.has(raw.nation), '國家不認得');
  if (!k.need(inList(CARD_TYPES, raw.type), '卡牌類型不認得')) return k.errors;
  k.need(isInt(raw.cost, 0, 99), '費用要是 0 到 99 的整數');
  k.need(inList(RARITIES, raw.rarity), '稀有度不認得');
  k.need(typeof raw.set === 'string' && raw.set.length > 0, '缺少系列（set）');
  k.need(inList(STATUSES, raw.status), '實作狀態不認得');
  const type = raw.type as CardDef['type'];
  if (isUnitType(type)) {
    k.need(isInt(raw.opCost, 0, 99), '單位要有行動費（0 到 99）');
    k.need(isInt(raw.attack, 0), '單位要有攻擊（0 到 999）');
    k.need(isInt(raw.defense, 1), '單位要有防禦（1 到 999）');
  } else for (const f of ['opCost', 'attack', 'defense', 'keywords'] as const) k.need(raw[f] === undefined, `指令和反制不能有「${f}」`);
  if (raw.keywords !== undefined && k.need(isObj(raw.keywords), '關鍵字格式不對') && isObj(raw.keywords)) {
    for (const [id, v] of Object.entries(raw.keywords)) k.need(isKeyword(id) && isInt(v, 1, 99), `關鍵字「${id}」不認得或數值不對`);
    if (raw.keywords.airborne) k.need(type === 'infantry' || type === 'tank', '只有步兵和坦克能空降');
  }
  if (raw.target !== undefined && k.need(isObj(raw.target) && inList(['friendly', 'enemy', 'any'], raw.target.side), '目標設定不對') && isObj(raw.target)) checkFilter(k, raw.target.filter, '目標');
  const effects = raw.effects ?? [];
  if (k.need(Array.isArray(effects) && effects.length <= 8, '效果要是清單，最多 8 個')) (effects as unknown[]).forEach((e, i) => checkEffect(k, e, i, raw, db));
  if (raw.pendingText !== undefined) k.need(raw.status === 'DATA_READY', '效果未完成的卡，狀態必須是 DATA_READY');
  else if (!isUnitType(type)) k.need(Array.isArray(effects) && effects.length > 0, '指令和反制一定要有效果');
  // 效果還沒做的反制，連對付什麼都還不知道，不能要求它寫
  if (type === 'countermeasure' && !(raw.pendingText !== undefined && raw.counter === undefined)) {
    const c = raw.counter;
    if (k.need(isObj(c) && inList(['ATTACK', 'ORDER', 'DEPLOY', 'MOVE'], c.on), '反制要寫對付哪種行動') && isObj(c)) {
      k.unknownKeys(c, ['on', 'sourceTypes', 'againstHq'], '反制條件');
      if (c.sourceTypes !== undefined) k.need(Array.isArray(c.sourceTypes) && c.sourceTypes.every((t) => inList(UNIT_TYPES, t)), '反制的兵種條件不對');
    }
  } else if (type !== 'countermeasure') k.need(raw.counter === undefined, '只有反制卡能有 counter');
  if (raw.art !== undefined) k.need(typeof raw.art === 'string' && (isImage(raw.art) || /^assets\/cards\/[\w.-]+$/.test(raw.art)), '圖片只能是內嵌圖片，或 assets/cards 裡的檔案');
  if (raw.look !== undefined && k.need(isObj(raw.look), '外觀設定不對') && isObj(raw.look)) {
    const l = raw.look, slots = ['enter', 'attack', 'death'];
    k.unknownKeys(l, ['style', 'sounds', 'fx'], '外觀設定');
    if (l.style !== undefined) k.need(isMediaId(l.style), '卡面樣式的代號不對');
    for (const f of ['sounds', 'fx'] as const) if (l[f] !== undefined) k.need(isObj(l[f]) && Object.entries(l[f]).every(([s, v]) => slots.includes(s) && isMediaRef(v)), f === 'fx' ? '特效設定不對' : '音效設定不對');
  }
  return k.errors;
}
