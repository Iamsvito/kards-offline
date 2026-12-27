import type { LineName } from '../cards/Card';
import { tryCounter } from '../effects/Countermeasures';
import type { Battle, View } from './Battle';
import { defenseOf, hqOwner, isPinned, locate, other, type GameState, type Ref, type Unit } from './GameState';
import { hasMechanic } from './keywords';
import { dealDamage, loseOnAct, sweepDeaths } from './mutations';
import { attackOf, maxAttacksOf, opCostOf } from './stats';
import { lineOrder } from './placement';
import { checkHq } from './WinCondition';

export const isGround = (u: Unit): boolean => u.type === 'infantry' || u.type === 'tank';

/** 這個單位現在能不能攻擊（不看目標）。回傳原因或 null。 */
export function attackBlock(v: View, u: Unit): string | null {
  if (attackOf(v, u) <= 0) return '攻擊力是 0，不能攻擊';
  if (u.sick) return '剛部署，下個回合才能行動';
  if (isPinned(v.s, u)) return '被壓制，暫時不能移動和攻擊';
  if (u.moved && u.type !== 'tank') return '這回合已經移動過';
  if (u.attacks >= maxAttacksOf(u)) return '這回合已經攻擊過';
  const cost = opCostOf(v, u);
  if (v.s.players[u.owner].kredit < cost) return `補給不足，攻擊需要 ${cost}`;
  return null;
}
/** 這個單位打得到的敵方線（不看守備） */
function linesInReach(v: View, u: Unit): LineName[] {
  return !isGround(u) ? ['front', 'support'] : locate(v.s, u.uid)?.line === 'front' ? ['support'] : ['front'];
}
/** 射程、煙幕、守備和戰鬥機攔截都考慮之後，可以打的目標 */
export function attackTargets(v: View, u: Unit): Ref[] {
  const foe = other(u.owner);
  return linesInReach(v, u).filter((line) => line === 'support' || v.s.front.owner === foe)
    .flatMap((line) => lineOrder(v.s, foe, line))
    .filter((ref) => !smoked(v.s, ref) && coversOf(v.s, u, ref).length === 0);
}
const smoked = (s: GameState, ref: Ref): boolean => { const u = locate(s, ref)?.unit; return u !== undefined && hasMechanic(u, 'unattackable'); };
const activeGuard = (u: Unit | undefined): u is Unit => u !== undefined && hasMechanic(u, 'mustBeAttacked') && !hasMechanic(u, 'unattackable');
/** 正在保護這個目標的守備單位：只有左右緊鄰的才算。守備單位自己不受其他守備保護，所以兩個並排都能打。 */
export function guardsOf(s: GameState, ref: Ref): Unit[] {
  const at = locate(s, ref), owner = at?.owner ?? hqOwner(ref);
  if (owner === null || activeGuard(at?.unit)) return [];
  const row = lineOrder(s, owner, at?.line ?? 'support'), i = row.indexOf(ref);
  return [row[i - 1], row[i + 1]].map((r) => (r === undefined ? undefined : locate(s, r)?.unit)).filter(activeGuard);
}
/** 會攔截轟炸機的戰鬥機：同一條線上所有戰鬥機。目標自己是戰鬥機時不需要別人攔截。 */
export function interceptorsOf(s: GameState, ref: Ref): Unit[] {
  const at = locate(s, ref), owner = at?.owner ?? hqOwner(ref);
  if (owner === null || at?.unit.type === 'fighter') return [];
  return (at?.line === 'front' ? s.front.units : s.players[owner].support).filter((x) => x.type === 'fighter' && !hasMechanic(x, 'unattackable'));
}
/** 擋在前面、讓 attacker 不能打這個目標的單位。火砲和轟炸機不理會守備；轟炸機要先過戰鬥機。 */
export function coversOf(s: GameState, attacker: Unit, ref: Ref): Unit[] {
  if (attacker.type === 'bomber') return interceptorsOf(s, ref);
  return attacker.type === 'artillery' ? [] : guardsOf(s, ref);
}
/** 打得到、但是被守備或戰鬥機擋住的目標（介面提示用） */
export function coveredTargets(v: View, u: Unit): Ref[] {
  const foe = other(u.owner);
  return linesInReach(v, u).filter((line) => line === 'support' || v.s.front.owner === foe)
    .flatMap((line) => lineOrder(v.s, foe, line)).filter((ref) => !smoked(v.s, ref) && coversOf(v.s, u, ref).length > 0);
}
/** 為什麼不能打這個目標（介面提示用） */
export function targetBlock(v: View, u: Unit, target: Ref): string | null {
  if (attackTargets(v, u).includes(target)) return null;
  const t = locate(v.s, target);
  if (hqOwner(target) === u.owner || t?.owner === u.owner) return '不能攻擊自己的部隊';
  if (smoked(v.s, target)) return '目標有煙幕，不能攻擊它';
  if (isGround(u) && locate(v.s, u.uid)?.line !== 'front' && t?.line !== 'front') return '步兵和坦克要先推進到前線，才能打支援線和總部';
  const cover = coversOf(v.s, u, target)[0];
  if (!cover) return '打不到這個目標';
  const name = v.db.get(cover.cardId).name;
  return u.type === 'bomber' ? `這條線有戰鬥機「${name}」攔截，轟炸機要先打它` : `旁邊的「${name}」在守備，要先打它`;
}
/** 防守方會不會反擊：火砲攻擊不受反擊；轟炸機攻擊只受戰鬥機反擊；轟炸機被打時不會反擊 */
export function retaliates(attacker: Unit, defender: Unit): boolean {
  if (attacker.type === 'artillery' || defender.type === 'bomber') return false;
  return attacker.type !== 'bomber' || defender.type === 'fighter';
}

export function resolveAttack(b: Battle, uid: string, target: Ref): void {
  const u = locate(b.s, uid)?.unit;
  if (!u) return;
  b.s.players[u.owner].kredit -= opCostOf(b, u);
  u.attacks++;
  const hits = locate(b.s, target)?.unit;
  b.bus.emit({ type: 'ATTACK', player: u.owner, uid, cardId: u.cardId, target, ...(hits ? { targetCardId: hits.cardId } : {}) });
  loseOnAct(b, u);
  const cancelled = tryCounter(b, { on: 'ATTACK', actor: u.owner, source: uid, target });
  b.drain();
  // 反制或觸發效果可能已經讓其中一方離場
  if (cancelled || b.s.phase === 'ended' || !locate(b.s, uid)) return;
  if (hqOwner(target) !== null) {
    dealDamage(b, target, attackOf(b, u), uid, 'combat');
  } else {
    const d = locate(b.s, target)?.unit;
    if (!d) return;
    exchange(b, u, d);
  }
  sweepDeaths(b);
  checkHq(b);
  b.drain();
}
function exchange(b: Battle, u: Unit, d: Unit): void {
  const hitBack = retaliates(u, d);
  const atk = attackOf(b, u), def = attackOf(b, d);
  // 伏擊每回合只有第一次被攻擊時有效，就算這次不能反擊也算用掉
  const ambush = hasMechanic(d, 'strikesFirst') && d.ambushTurn !== b.s.turn;
  if (ambush) d.ambushTurn = b.s.turn;
  if (hitBack && ambush) {
    dealDamage(b, u.uid, def, d.uid, 'combat');
    if (defenseOf(u) > 0) dealDamage(b, d.uid, atk, u.uid, 'combat');
    return;
  }
  dealDamage(b, d.uid, atk, u.uid, 'combat');
  if (hitBack) dealDamage(b, u.uid, def, d.uid, 'combat');
}
