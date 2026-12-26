import type { CounterRequirement } from '../cards/Card';
import type { Battle } from '../engine/Battle';
import { hqOwner, locate, other, plainCard, type PlayerId, type Ref } from '../engine/GameState';

export interface CounterEvent { on: CounterRequirement['on']; actor: PlayerId; source?: Ref; target?: Ref }

function matches(b: Battle, c: CounterRequirement, e: CounterEvent): boolean {
  if (c.on !== e.on) return false;
  const src = e.source === undefined ? undefined : locate(b.s, e.source)?.unit;
  if (c.sourceTypes && (!src || !c.sourceTypes.includes(src.type))) return false;
  if (c.againstHq && (e.target === undefined || hqOwner(e.target) === null)) return false;
  return true;
}
/** 對手做出行動時檢查手上已經啟動的反制。每個行動最多翻開一張，照手牌順序。回傳行動是否被取消。 */
export function tryCounter(b: Battle, e: CounterEvent): boolean {
  if (b.s.phase === 'ended') return false;
  const owner = other(e.actor);
  const { hand, discard } = b.s.players[owner];
  const index = hand.findIndex((c) => { if (c.paid === undefined) return false; const r = b.db.get(c.cardId).counter; return r !== undefined && matches(b, r, e); });
  const inst = hand[index];
  if (!inst) return false;
  hand.splice(index, 1);
  discard.push(plainCard(inst));
  b.bus.emit({ type: 'COUNTER_FIRED', player: owner, cardId: inst.cardId });
  const interrupt = { cancelled: false };
  for (const effect of b.db.get(inst.cardId).effects ?? [])
    b.runEffect(effect, {
      owner, cardId: inst.cardId, depth: 1, interrupt,
      ...(e.source !== undefined ? { eventSource: e.source } : {}), ...(e.target !== undefined ? { eventTarget: e.target } : {}),
    });
  if (interrupt.cancelled) b.bus.emit({ type: 'CANCELLED', player: e.actor, ...(e.source !== undefined ? { uid: e.source } : {}) });
  return interrupt.cancelled;
}
