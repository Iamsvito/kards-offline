import type { View } from '../engine/Battle';
import { coversOf, isGround } from '../engine/CombatResolver';
import { defenseOf, hqRef, other, publicKredit, unitsOf, type GameAction, type GameState, type PlayerId, type Unit } from '../engine/GameState';
import { moraleLoss } from '../engine/keywords';
import { attackOf, maxAttacksOf } from '../engine/stats';

const KEYWORD_VALUE: Record<string, number> = { blitz: 0.2, fury: 1.5, guard: 1.2, armor: 1.5, smoke: 0.8, ambush: 0.7, airborne: 0, mobilize: 1.8, bond: 0.3, entrench: 0.3, coop: -0.3 };

export function unitValue(v: View, u: Unit): number {
  let n = attackOf(v, u) * 1.2 + defenseOf(u) * 0.9 + 0.6;
  for (const k in u.keywords) n += KEYWORD_VALUE[k] ?? 0;
  if (!isGround(u)) n += 1;
  if (v.db.get(u.cardId).effects?.some((e) => e.trigger !== 'ON_DEPLOY')) n += 1.2;
  // 下個回合動不了的單位，價值打折
  if (u.pinned > v.s.turn) n -= attackOf(v, u) * 0.7;
  return n;
}
/** 這一方下個回合能對敵方總部造成的傷害（粗估，會考慮守備和戰鬥機攔截） */
export function hqPressure(v: View, p: PlayerId): number {
  const hq = hqRef(other(p)), holdsFront = v.s.front.owner === p || v.s.front.owner === null;
  return unitsOf(v.s, p).reduce((sum, u) => {
    if (u.pinned > v.s.turn) return sum;
    const reach = !isGround(u) || v.s.front.units.includes(u) || (u.type === 'tank' && holdsFront);
    return sum + (reach && coversOf(v.s, u, hq).length === 0 ? attackOf(v, u) * maxAttacksOf(u) : 0);
  }, 0);
}
const hqValue = (hp: number): number => hp * 0.8 - Math.max(0, 10 - hp) ** 2 * 0.12;

/** 局面分數：正的代表對 me 有利 */
export function evaluate(v: View, me: PlayerId): number {
  const { s } = v;
  if (s.phase === 'ended') return s.winner === me ? 10000 : s.winner === 'draw' ? -500 : -10000;
  const side = (p: PlayerId): number => {
    const pl = s.players[p];
    let n = hqValue(pl.hq);
    for (const u of unitsOf(s, p)) n += unitValue(v, u);
    n += pl.hand.length * 1.3 + pl.hand.reduce((a, c) => a + (c.paid === undefined ? 0 : 0.3 + v.db.get(c.cardId).cost * 0.5), 0);
    n += s.delayed.filter((d) => d.owner === p).length * 2.5;
    if (s.front.owner === p) n += 3 + s.front.units.reduce((a, u) => a + (isGround(u) ? 0.5 : -0.5), 0);
    return n;
  };
  const foe = other(me);
  let n = side(me) - side(foe);
  const threat = hqPressure(v, foe), push = hqPressure(v, me);
  // 士氣傷害在回合開始時一定會扣，不像攻擊還能擋，所以算得比威脅重
  const myLoss = moraleLoss(s, me), foeLoss = moraleLoss(s, foe);
  n -= threat * 0.35 + myLoss * 1.2; n += push * 0.35 + foeLoss * 1.2;
  if (threat + myLoss >= s.players[me].hq) n -= 25;
  if (push + foeLoss >= s.players[foe].hq) n += 12;
  return n;
}
/** 對手手上可能有啟動的反制。只看得到他留了多少補給、有幾張手牌，所以只能猜。 */
export function counterGuess(s: GameState, foe: PlayerId): number {
  const p = s.players[foe];
  return publicKredit(p) < 1 ? 0 : Math.min(1, p.hand.length * 0.15);
}
/** 用貴重單位攻擊或打高費指令時，被反制的風險 */
export function counterRisk(v: View, a: GameAction, hidden: number): number {
  if (!hidden) return 0;
  if (a.type === 'ATTACK') { const u = unitsOf(v.s, a.player).find((x) => x.uid === a.uid); return u ? unitValue(v, u) * 0.06 * hidden : 0; }
  if (a.type === 'PLAY_CARD') { const c = v.s.players[a.player].hand.find((x) => x.uid === a.uid); const d = c && v.db.get(c.cardId); return d?.type === 'order' ? d.cost * 0.25 * hidden : 0; }
  return 0;
}
