import type { CardDef, Condition, EffectAction, EffectDef, EffectTarget, Side, TargetFilter, TargetRequirement, Trigger } from './Card';
import type { CardDatabase } from './CardDatabase';
import { TYPE_NAMES } from './labels';
import { keywordInfo } from '../engine/keywords';
import { nations } from '../nations/NationRegistry';

/** 規則文字一律從效果資料產生，所以卡面不會和實際效果不一致。 */
const SIDE: Record<Side, string> = { friendly: '友方', enemy: '敵方', any: '' };

function noun(side: Side, f: TargetFilter = {}): string {
  const line = f.line === 'front' ? '前線' : f.line === 'support' ? '支援線' : '';
  const nation = f.nations?.map((n) => nations.find(n)?.name ?? n).join('或') ?? '';
  const type = f.types ? f.types.map((t) => TYPE_NAMES[t]).join('或') : '單位';
  const extra = `${f.damaged ? '受傷的' : ''}${f.keyword ? `有「${keywordInfo(f.keyword).name}」的` : ''}${f.maxCost !== undefined ? `費用 ${f.maxCost} 以下的` : ''}`;
  return `${f.excludeSelf ? '其他' : ''}${SIDE[side]}${line}${extra}${nation}${type}`;
}
export function describeRequirement(r: TargetRequirement): string {
  return `一個${noun(r.side, r.filter)}${r.includeHq ? '或總部' : ''}`;
}
function who(t: EffectTarget | undefined, c: CardDef): string {
  if (!t) return '';
  switch (t.kind) {
    case 'chosen': return c.target ? describeRequirement(c.target) : '目標';
    case 'self': return '自己';
    case 'eventSource': return c.type === 'countermeasure' ? '該單位' : '觸發的單位';
    case 'eventTarget': return '攻擊目標';
    case 'adjacent': return '相鄰的友軍';
    case 'hq': return t.side === 'friendly' ? '我方總部' : '敵方總部';
    case 'all': return `所有${noun(t.side, t.filter)}`;
    case 'random': return `隨機 ${t.count} 個${noun(t.side, t.filter)}`;
  }
}
const signed = (n: number, sign: '+' | '-'): string => `${sign}${n}`;

function describeAction(a: EffectAction, c: CardDef, db: CardDatabase, seen: { chosen: boolean }): string {
  let t = who(a.target, c);
  if (a.target?.kind === 'chosen') { if (seen.chosen) t = '它'; seen.chosen = true; }
  const until = a.duration === 'turn' ? '，直到回合結束' : '';
  const name = (id: string | undefined): string => (id ? `「${db.find(id)?.name ?? id}」` : '');
  switch (a.action) {
    case 'DAMAGE': return `對${t}造成 ${a.amount} 點傷害${(a.repeat ?? 1) > 1 ? `，重複 ${a.repeat} 次` : ''}`;
    case 'HEAL': return `${t}回復 ${a.amount} 點防禦`;
    case 'BUFF': return `${t} +${a.attack}/+${a.defense}${until}`;
    case 'DEBUFF': return `${t} ${signed(a.attack ?? 0, '-')}/${signed(a.defense ?? 0, '-')}${until}`;
    case 'DRAW': return `${a.side === 'enemy' ? '對手' : ''}抽 ${a.count} 張${a.cardType ? TYPE_NAMES[a.cardType] : ''}牌`;
    case 'DISCARD': return `${a.side === 'enemy' ? '對手' : '你'}隨機棄掉 ${a.count} 張手牌`;
    case 'DESTROY': return `擊毀${t}`;
    case 'SUMMON': return `在支援線部署 ${a.count} 個${name(a.cardId)}`;
    case 'TRANSFORM': return `把${t}變成${name(a.cardId)}`;
    case 'RETURN_TO_HAND': return `讓${t}回到擁有者手上`;
    case 'ADD_KREDIT': return `這回合多 ${a.amount} 點補給`;
    case 'REDUCE_COST': return a.target?.kind === 'all' ? `你的${noun('any', a.target.filter)}卡費用 -${a.amount}` : `${a.scope === 'random' ? '隨機一張手牌' : '你的所有手牌'}費用 -${a.amount}`;
    case 'COPY': return `把 ${a.count ?? 1} 張${t}的複製卡加入手牌`;
    case 'RANDOM_EFFECT': return `隨機發動一項：${(a.options ?? []).map((o) => o.map((x) => describeAction(x, c, db, seen)).join('並')).join('；')}`;
    case 'SET_KEYWORD': return `${t}獲得「${a.keyword ? keywordInfo(a.keyword).name : ''}${a.value && a.value > 1 ? ` ${a.value}` : ''}」`;
    case 'REMOVE_KEYWORD': return `${t}失去「${a.keyword ? keywordInfo(a.keyword).name : ''}」`;
    case 'READY': return `${t}這回合可以再行動`;
    case 'SUPPRESS': return `壓制${t}（下回合不能行動）`;
    case 'RETREAT': return `讓${t}後撤到支援線`;
    case 'CANCEL': return '取消這次行動';
  }
}
const TRIGGER_TEXT: Record<Trigger, string> = {
  ON_PLAY: '', ON_COUNTER: '', PASSIVE: '在場時：', DELAYED: '', ON_DEPLOY: '部署：', ON_ATTACK: '攻擊時：', ON_DEFEND: '被攻擊時：',
  ON_DEATH: '被擊毀時：', ON_MOVE: '移動時：', ON_DAMAGE: '受到傷害時：', ON_TURN_START: '你的回合開始時：', ON_TURN_END: '你的回合結束時：',
  ON_ORDER_PLAYED: '你打出指令時：', ON_UNIT_DESTROYED: '有單位被擊毀時：', ON_FRONTLINE_CAPTURE: '你佔領前線時：',
};
function triggerText(e: EffectDef): string {
  if (e.trigger === 'DELAYED') return `${e.delay ?? 1} 個自己的回合後：`;
  if (e.trigger === 'ON_UNIT_DESTROYED' && e.scope && e.scope !== 'any') return `${SIDE[e.scope]}單位被擊毀時：`;
  if (e.trigger === 'ON_ORDER_PLAYED' && e.scope === 'enemy') return '對手打出指令時：';
  if (e.trigger === 'ON_ORDER_PLAYED' && e.scope === 'any') return '有人打出指令時：';
  if (e.trigger === 'ON_TURN_START' && e.scope === 'any') return '每個回合開始時：';
  if (e.trigger === 'ON_FRONTLINE_CAPTURE' && e.scope === 'enemy') return '敵方佔領前線時：';
  return TRIGGER_TEXT[e.trigger];
}
function conditionText(c: Condition | undefined): string {
  if (!c) return '';
  switch (c.type) {
    case 'CONTROLS_FRONT': return '如果你控制前線，';
    case 'ENEMY_CONTROLS_FRONT': return '如果敵方控制前線，';
    case 'FEWER_UNITS': return '如果單位比對手少，';
    case 'LOWER_HQ': return '如果總部防禦落後，';
    case 'HQ_AT_MOST': return `如果你的總部防禦在 ${c.amount} 以下，`;
    case 'FRIENDLY_UNITS_AT_LEAST': return `如果你有 ${c.amount} 個以上的單位，`;
    case 'MAX_KREDIT_AT_LEAST': return `如果你的補給上限達到 ${c.amount}，`;
    case 'HAND_AT_MOST': return `如果你的手牌在 ${c.amount} 張以下，`;
  }
}
function counterText(c: CardDef): string {
  const r = c.counter;
  if (!r) return '';
  const unit = `敵方${r.sourceTypes ? r.sourceTypes.map((t) => TYPE_NAMES[t]).join('或') : '單位'}`;
  switch (r.on) {
    case 'ATTACK': return `${unit}攻擊${r.againstHq ? '總部' : ''}時：`;
    case 'MOVE': return `${unit}移動到前線時：`;
    case 'DEPLOY': return `${unit}部署時：`;
    case 'ORDER': return '敵方打出指令時：';
  }
}
export function keywordLabels(c: Pick<CardDef, 'keywords'>): string[] {
  return Object.entries(c.keywords ?? {}).filter(([, v]) => v).map(([k, v]) => {
    const info = keywordInfo(k as Parameters<typeof keywordInfo>[0]);
    return info.hasValue ? `${info.name} ${v}` : info.name;
  });
}
/** 不含關鍵字的效果文字 */
export function effectText(c: CardDef, db: CardDatabase): string {
  const parts = (c.effects ?? []).map((e) => {
    const seen = { chosen: false };
    const once = e.oncePerTurn ? '（每回合一次）' : '';
    return `${triggerText(e)}${conditionText(e.condition)}${e.actions.map((a) => describeAction(a, c, db, seen)).join('，')}${once}。`;
  });
  return counterText(c) + parts.join('') + (c.pendingText ? `〔效果未完成〕${c.pendingText}` : '');
}
