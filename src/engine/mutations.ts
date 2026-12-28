import { isUnitType, type CardType, type KeywordId, type LineName } from '../cards/Card';
import type { Battle } from './Battle';
import { defenseOf, hqOwner, hqRef, locate, other, type CardInstance, type PlayerId, type Ref, type Unit } from './GameState';
import { hasMechanic, MECHANICS, mechanicsOf } from './keywords';
import { getTerrain, RULES } from './rules';
import { reduceDamage } from './stats';

/** 所有會改變局面的基本動作。效果、戰鬥、移動都走這裡，規則只寫一次。 */

export function makeCard(b: Battle, cardId: string): CardInstance {
  return { uid: `c${b.s.nextUid++}`, cardId, costMod: 0 };
}
export function buildUnit(b: Battle, cardId: string, owner: PlayerId, uid: string): Unit {
  const c = b.db.get(cardId);
  if (!isUnitType(c.type)) throw new Error(`${cardId} 不是單位卡`);
  const u: Unit = {
    uid, cardId, owner, type: c.type, nation: c.nation, attack: c.attack ?? 0, tempAttack: 0, maxDefense: c.defense ?? 1, damage: 0,
    opCost: c.opCost ?? 0, keywords: { ...c.keywords }, sick: true, moved: false, attacks: 0, pinned: 0, ambushTurn: 0, entrenched: false, used: {},
  };
  for (const { id, m } of mechanicsOf(u)) if (m.excludes && u.keywords[m.excludes]) delete u.keywords[id];
  u.sick = !hasMechanic(u, 'actsOnDeploy');
  return u;
}
export function frontOpenFor(b: { s: Battle['s'] }, p: PlayerId): boolean {
  return (b.s.front.owner === null || b.s.front.owner === p) && b.s.front.units.length < RULES.frontSlots;
}
export const supportOpenFor = (b: { s: Battle['s'] }, p: PlayerId): boolean => b.s.players[p].support.length < RULES.supportUnitSlots;

/** 這張單位卡會部署到哪一條線；null 代表沒有位置 */
export function deployLine(b: { s: Battle['s'] }, p: PlayerId, probe: Unit): LineName | null {
  const wantsFront = mechanicsOf(probe).some((x) => x.m.deployLine === 'front');
  if (wantsFront && frontOpenFor(b, p)) return 'front';
  return supportOpenFor(b, p) ? 'support' : null;
}
/** onEntered 在單位就位後、佔領事件之前呼叫，讓「移動」先於「佔領」發生 */
export function enterFront(b: Battle, u: Unit, onEntered?: () => void, at = b.s.front.units.length): void {
  const captured = b.s.front.owner !== u.owner;
  b.s.front.owner = u.owner;
  b.s.front.units.splice(at, 0, u);
  for (const { id, m } of mechanicsOf(u)) if (m.supportOnly) removeKeyword(b, u.uid, id);
  onEntered?.();
  for (const { m } of mechanicsOf(u)) {
    const d = m.onEnterFront?.(u);
    if (d) changeStats(b, u.uid, d.attack, d.defense);
  }
  if (captured) b.bus.emit({ type: 'FRONT_CAPTURED', player: u.owner, uid: u.uid, cardId: u.cardId });
}
/** at 把總部也算成一個位置 */
export function enterSupport(b: Battle, u: Unit, at?: number): void {
  const pl = b.s.players[u.owner];
  const slot = at ?? pl.support.length + 1, leftOfHq = slot <= pl.hqIndex;
  pl.support.splice(leftOfHq ? slot : slot - 1, 0, u);
  if (leftOfHq) pl.hqIndex++;
}
export function releaseFrontIfEmpty(b: Battle): void {
  if (b.s.front.units.length === 0) b.s.front.owner = null;
}
export function placeUnit(b: Battle, u: Unit, line: LineName, event: 'DEPLOY' | 'SUMMON', at?: number): void {
  const kw = getTerrain(b.s.terrain).mods.deployKeyword?.[u.type];
  if (kw && !(MECHANICS[kw].excludes && u.keywords[MECHANICS[kw].excludes])) u.keywords[kw] ??= 1;
  if (line === 'support') enterSupport(b, u, at);
  b.bus.emit({ type: event, player: u.owner, uid: u.uid, cardId: u.cardId });
  if (line === 'front') enterFront(b, u, undefined, at);
}
/** 從場上拿走單位（不觸發死亡） */
export function removeUnit(b: Battle, uid: Ref): Unit | null {
  const at = locate(b.s, uid);
  if (!at) return null;
  if (at.line === 'front') { b.s.front.units.splice(at.index, 1); releaseFrontIfEmpty(b); }
  else {
    const pl = b.s.players[at.owner];
    pl.support.splice(at.index, 1);
    if (at.index < pl.hqIndex) pl.hqIndex--;
  }
  return at.unit;
}
/** 對單位或總部造成傷害，回傳實際傷害。死亡由 sweepDeaths 統一處理。cause 是 combat 時，重甲才有效。 */
export function dealDamage(b: Battle, target: Ref, amount: number, source?: Ref, cause: 'combat' | 'effect' = 'effect'): number {
  if (amount <= 0) return 0;
  const hq = hqOwner(target);
  if (hq !== null) {
    b.s.players[hq].hq -= amount;
    b.bus.emit({ type: 'DAMAGE', player: hq, target, amount, ...(source ? { uid: source } : {}) });
    return amount;
  }
  const u = locate(b.s, target)?.unit;
  if (!u) return 0;
  const real = reduceDamage(b, u, amount, cause);
  u.damage += real;
  b.bus.emit({ type: 'DAMAGE', player: u.owner, target, targetCardId: u.cardId, amount: real, ...(source ? { uid: source } : {}) });
  if (real > 0) for (const { id, m } of mechanicsOf(u)) if (m.lostOnDamage) removeKeyword(b, u.uid, id);
  return real;
}
/** 士氣傷害：依這場對戰的觸發次數扣 1、2、3…。不走 dealDamage，所以不會被減少或轉移，也不發出 DAMAGE 事件。 */
export function moraleDamage(b: Battle, u: Unit): void {
  const pl = b.s.players[u.owner], amount = ++pl.morale;
  pl.hq -= amount;
  b.bus.emit({ type: 'MORALE', player: u.owner, uid: u.uid, cardId: u.cardId, target: hqRef(u.owner), amount });
}
export function heal(b: Battle, target: Ref, amount: number): void {
  const hq = hqOwner(target);
  if (hq !== null) {
    const p = b.s.players[hq];
    const n = Math.min(p.hqMax - p.hq, amount);
    if (n > 0) { p.hq += n; b.bus.emit({ type: 'HEAL', player: hq, target, amount: n }); }
    return;
  }
  const u = locate(b.s, target)?.unit;
  if (!u) return;
  const n = Math.min(u.damage, amount);
  if (n > 0) { u.damage -= n; b.bus.emit({ type: 'HEAL', player: u.owner, target, targetCardId: u.cardId, amount: n }); }
}
export function changeStats(b: Battle, target: Ref, attack: number, defense: number, temporary = false): void {
  const u = locate(b.s, target)?.unit;
  if (!u) return;
  if (temporary) u.tempAttack += attack;
  else u.attack = Math.max(0, u.attack + attack);
  u.maxDefense += defense;
  b.bus.emit({ type: 'STATS', player: u.owner, target, targetCardId: u.cardId, attack, defense });
}
/** 給關鍵字。煙幕給不了前線的單位和守備單位；有煙幕的單位得到守備時，煙幕會消失。 */
export function setKeyword(b: Battle, target: Ref, keyword: KeywordId, value: number): void {
  const at = locate(b.s, target), u = at?.unit;
  if (!u) return;
  const { supportOnly, excludes } = MECHANICS[keyword];
  if ((supportOnly && at.line === 'front') || (excludes && u.keywords[excludes])) return;
  for (const { id, m } of mechanicsOf(u)) if (m.excludes === keyword) removeKeyword(b, u.uid, id);
  u.keywords[keyword] = value;
  if (hasMechanic(u, 'actsOnDeploy')) u.sick = false;
  b.bus.emit({ type: 'KEYWORD_ADDED', player: u.owner, target, targetCardId: u.cardId, keyword });
}
export function removeKeyword(b: Battle, target: Ref, keyword: KeywordId): void {
  const u = locate(b.s, target)?.unit;
  if (!u || !u.keywords[keyword]) return;
  delete u.keywords[keyword];
  b.bus.emit({ type: 'KEYWORD_REMOVED', player: u.owner, target, targetCardId: u.cardId, keyword });
}
/** 移動或攻擊後失去的關鍵字（煙幕） */
export function loseOnAct(b: Battle, u: Unit): void {
  for (const { id, m } of mechanicsOf(u)) if (m.lostOnAct) removeKeyword(b, u.uid, id);
}
export function drawCards(b: Battle, p: PlayerId, count: number): void {
  const pl = b.s.players[p];
  for (let i = 0; i < count; i++) {
    const c = pl.deck.shift();
    if (!c) {
      pl.fatigue++;
      b.bus.emit({ type: 'FATIGUE', player: p, amount: pl.fatigue });
      dealDamage(b, p === 0 ? 'hq0' : 'hq1', pl.fatigue);
    } else if (pl.hand.length >= RULES.handMax) {
      pl.discard.push(c);
      b.bus.emit({ type: 'BURN', player: p, cardId: c.cardId });
    } else {
      pl.hand.push(c);
      b.bus.emit({ type: 'DRAW', player: p, cardId: c.cardId });
    }
  }
}
/** 從牌庫上面往下找，抽指定種類的卡。找不到就不抽，也不算牌庫抽空。 */
export function drawType(b: Battle, p: PlayerId, type: CardType, count: number): void {
  const pl = b.s.players[p];
  for (let i = 0; i < count; i++) {
    const at = pl.deck.findIndex((c) => b.db.get(c.cardId).type === type);
    if (at < 0) return;
    pl.deck.unshift(...pl.deck.splice(at, 1));
    drawCards(b, p, 1);
  }
}
export function discardUnitCard(b: Battle, u: Unit): void {
  if (!b.db.get(u.cardId).token) b.s.players[u.owner].discard.push({ uid: u.uid, cardId: u.cardId, costMod: 0 });
}
/** 移除防禦歸零的單位並發出死亡事件。回傳死亡數量。 */
export function sweepDeaths(b: Battle): number {
  const dead = ([b.s.active, other(b.s.active)] as const).flatMap((p) => [
    ...b.s.players[p].support, ...(b.s.front.owner === p ? b.s.front.units : []),
  ].filter((u) => defenseOf(u) <= 0));
  for (const u of dead) removeUnit(b, u.uid);
  for (const u of dead) {
    discardUnitCard(b, u);
    ghosts.set(u.uid, u);
    b.bus.emit({ type: 'DEATH', player: u.owner, uid: u.uid, cardId: u.cardId });
    ghosts.delete(u.uid);
  }
  return dead.length;
}
/** 死亡事件發出的當下，讓觸發管理器拿到已經離場的單位 */
export const ghosts = new Map<string, Unit>();
