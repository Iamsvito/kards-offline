import type { EffectTarget, TargetFilter, TargetRequirement, Side } from '../cards/Card';
import type { EffectContext, View } from '../engine/Battle';
import { allUnits, hqRef, locate, other, unitsOf, type PlayerId, type Ref, type Unit, defenseOf } from '../engine/GameState';
import { adjacentTo } from '../engine/placement';
import { sample } from '../engine/rng';

export function matchesFilter(v: View, u: Unit, f: TargetFilter | undefined, selfUid?: string): boolean {
  if (!f) return true;
  if (f.types && !f.types.includes(u.type)) return false;
  if (f.nations && !f.nations.includes(u.nation)) return false;
  if (f.keyword && !u.keywords[f.keyword]) return false;
  if (f.damaged && u.damage === 0) return false;
  if (f.excludeSelf && u.uid === selfUid) return false;
  if (f.maxCost !== undefined && v.db.get(u.cardId).cost > f.maxCost) return false;
  if (f.line && locate(v.s, u.uid)?.line !== f.line) return false;
  return true;
}
function pool(v: View, owner: PlayerId, side: Side): Unit[] {
  if (side === 'friendly') return unitsOf(v.s, owner);
  if (side === 'enemy') return unitsOf(v.s, other(owner));
  return allUnits(v.s);
}
const alive = (u: Unit): boolean => defenseOf(u) > 0;

/** 玩家可以選的目標。煙幕只擋單位的攻擊，指令和部署效果還是選得到。 */
export function legalChoices(v: View, owner: PlayerId, req: TargetRequirement, selfUid?: string): Ref[] {
  const refs = pool(v, owner, req.side)
    .filter((u) => alive(u) && matchesFilter(v, u, req.filter, selfUid))
    .map((u) => u.uid);
  if (req.includeHq) {
    if (req.side !== 'friendly') refs.push(hqRef(other(owner)));
    if (req.side !== 'enemy') refs.push(hqRef(owner));
  }
  return refs;
}
/** 效果執行時實際影響的目標。範圍和隨機效果會打到煙幕單位。 */
export function resolveTargets(v: View, t: EffectTarget, ctx: EffectContext): Ref[] {
  const single = (r: Ref | undefined): Ref[] => (r === undefined ? [] : [r]);
  switch (t.kind) {
    case 'chosen': return single(ctx.chosen);
    case 'self': return single(ctx.self?.uid);
    case 'eventSource': return single(ctx.eventSource);
    case 'eventTarget': return single(ctx.eventTarget);
    case 'adjacent': return ctx.self ? adjacentTo(v.s, ctx.self.uid) : [];
    case 'hq': return [hqRef(t.side === 'friendly' ? ctx.owner : other(ctx.owner))];
    case 'all': case 'random': {
      const found = pool(v, ctx.owner, t.side).filter((u) => alive(u) && matchesFilter(v, u, t.filter, ctx.self?.uid));
      const picked = t.kind === 'random' ? sample(v.s, found, t.count) : found;
      return picked.map((u) => u.uid);
    }
  }
}
