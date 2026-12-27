import type { ActionTable } from '../EffectRegistry';
import { buildUnit, discardUnitCard, enterSupport, makeCard, placeUnit, removeUnit, supportOpenFor } from '../../engine/mutations';
import { locate } from '../../engine/GameState';
import { RULES } from '../../engine/rules';
import { UNIT_TARGETS } from './damage';

export const unitActions: ActionTable = {
  SUMMON: {
    required: ['cardId', 'count'],
    run: (b, a, ctx) => {
      for (let i = 0; a.cardId && i < (a.count ?? 1) && supportOpenFor(b, ctx.owner); i++)
        placeUnit(b, buildUnit(b, a.cardId, ctx.owner, makeCard(b, a.cardId).uid), 'support', 'SUMMON');
    },
  },
  /** 換成另一張單位卡：原本的傷害和增益都清掉，這回合的行動狀態保留 */
  TRANSFORM: {
    required: ['target', 'cardId'], targets: [...UNIT_TARGETS],
    run: (b, a, _ctx, targets) => {
      for (const t of targets()) {
        const at = locate(b.s, t);
        if (!at || !a.cardId) continue;
        const { sick, moved, attacks, pinned } = at.unit;
        Object.assign(at.unit, buildUnit(b, a.cardId, at.owner, at.unit.uid));
        if (!at.unit.keywords.blitz) at.unit.sick = sick;
        at.unit.moved = moved; at.unit.attacks = attacks; at.unit.pinned = pinned;
        b.bus.emit({ type: 'TRANSFORM', player: at.owner, target: t, targetCardId: a.cardId });
      }
    },
  },
  /** 後撤：從前線退回自己支援線的最右邊；支援線滿了就留在原地。不算移動，不觸發「移動時」 */
  RETREAT: {
    required: ['target'], targets: [...UNIT_TARGETS],
    run: (b, _a, _ctx, targets) => {
      for (const t of targets()) {
        const at = locate(b.s, t);
        if (at?.line !== 'front' || !supportOpenFor(b, at.owner)) continue;
        removeUnit(b, t);
        enterSupport(b, at.unit);
        b.bus.emit({ type: 'RETREAT', player: at.owner, target: t, targetCardId: at.unit.cardId });
      }
    },
  },
  /** 回到擁有者手上；手牌滿了就進棄牌堆，衍生單位直接消失 */
  RETURN_TO_HAND: {
    required: ['target'], targets: [...UNIT_TARGETS],
    run: (b, _a, _ctx, targets) => {
      for (const t of targets()) {
        const u = removeUnit(b, t);
        if (!u) continue;
        const hand = b.s.players[u.owner].hand;
        if (hand.length >= RULES.handMax) discardUnitCard(b, u);
        else if (!b.db.get(u.cardId).token) hand.push({ uid: u.uid, cardId: u.cardId, costMod: 0 });
        b.bus.emit({ type: 'RETURN', player: u.owner, uid: u.uid, cardId: u.cardId });
      }
    },
  },
};
