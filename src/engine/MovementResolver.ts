import { tryCounter } from '../effects/Countermeasures';
import type { Battle, View } from './Battle';
import { isPinned, locate, type Unit } from './GameState';
import { enterFront, frontOpenFor, loseOnAct, removeUnit } from './mutations';
import { opCostOf } from './stats';

/** 移動只有一個方向：支援線到前線。所有兵種都能移動；只有坦克移動後還能攻擊。 */
export function moveBlock(v: View, u: Unit): string | null {
  if (locate(v.s, u.uid)?.line === 'front') return '已經在前線，單位不能自己退回支援線';
  if (u.sick) return '剛部署，下個回合才能行動';
  if (isPinned(v.s, u)) return '被壓制，暫時不能移動和攻擊';
  if (u.moved) return '這回合已經移動過';
  if (u.attacks > 0 && u.type !== 'tank') return '這回合已經攻擊過';
  const cost = opCostOf(v, u);
  if (v.s.players[u.owner].kredit < cost) return `補給不足，移動需要 ${cost}`;
  if (v.s.front.owner !== null && v.s.front.owner !== u.owner) return '前線被敵軍佔住，要先把他們清掉';
  return frontOpenFor(v, u.owner) ? null : '前線已經滿了';
}

export function resolveMove(b: Battle, uid: string, to?: number): void {
  const u = locate(b.s, uid)?.unit;
  if (!u) return;
  b.s.players[u.owner].kredit -= opCostOf(b, u);
  u.moved = true;
  removeUnit(b, uid);
  enterFront(b, u, () => b.bus.emit({ type: 'MOVE', player: u.owner, uid, cardId: u.cardId, target: 'front' }), to);
  loseOnAct(b, u);
  tryCounter(b, { on: 'MOVE', actor: u.owner, source: uid });
  b.drain();
}
