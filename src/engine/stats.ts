import { isUnitType, type EffectAction } from '../cards/Card';
import { matchesFilter } from '../effects/TargetSelector';
import type { View } from './Battle';
import { locate, unitsOf, type CardInstance, type PlayerId, type Unit } from './GameState';
import { mechanicsOf } from './keywords';
import { adjacentTo } from './placement';
import { getTerrain } from './rules';

/** 走過場上所有光環（PASSIVE）的動作 */
function* passives(v: View, owner: PlayerId): Generator<{ src: Unit; a: EffectAction }> {
  for (const src of unitsOf(v.s, owner))
    for (const e of v.db.get(src.cardId).effects ?? [])
      if (e.trigger === 'PASSIVE') for (const a of e.actions) yield { src, a };
}
/** 目前的攻擊力：基礎 + 本回合加成 + 關鍵字 + 光環 + 地形，最低 0 */
export function attackOf(v: View, u: Unit): number {
  let n = u.attack + u.tempAttack;
  for (const { m } of mechanicsOf(u)) n += m.attackBonus?.(v.s, u) ?? 0;
  for (const { src, a } of passives(v, u.owner))
    if (a.action === 'BUFF' && (a.target?.kind === 'adjacent' ? adjacentTo(v.s, src.uid).includes(u.uid) : a.target?.kind === 'all' && matchesFilter(v, u, a.target.filter, src.uid))) n += a.attack ?? 0;
  if (n > 0) n += getTerrain(v.s.terrain).mods.attack?.[u.type] ?? 0;
  return Math.max(0, n);
}
export function opCostOf(v: View, u: Unit): number {
  return u.opCost + (getTerrain(v.s.terrain).mods.opCost?.[u.type] ?? 0);
}
export function cardCostOf(v: View, p: PlayerId, c: CardInstance): number {
  const def = v.db.get(c.cardId);
  let n = def.cost - c.costMod;
  for (const { a } of passives(v, p)) {
    if (a.action !== 'REDUCE_COST') continue;
    const types = a.target?.kind === 'all' ? a.target.filter?.types : undefined;
    if (!types || (isUnitType(def.type) && types.includes(def.type))) n -= a.amount ?? 0;
  }
  return Math.max(0, n);
}
/** 減傷之後的實際傷害。關鍵字（重甲）只擋戰鬥傷害，地形不分來源。 */
export function reduceDamage(v: View, u: Unit, amount: number, cause: 'combat' | 'effect'): number {
  let n = amount;
  if (cause === 'combat') for (const { m, value } of mechanicsOf(u)) n -= m.reduceDamage?.(value) ?? 0;
  if (locate(v.s, u.uid)?.line === 'front') n -= getTerrain(v.s.terrain).mods.frontArmor?.[u.type] ?? 0;
  return Math.max(0, n);
}
export function maxAttacksOf(u: Unit): number {
  return Math.max(1, ...mechanicsOf(u).map((x) => x.m.maxAttacks ?? 1));
}
