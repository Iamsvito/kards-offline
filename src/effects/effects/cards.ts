import type { ActionTable } from '../EffectRegistry';
import { drawCards, drawType, makeCard } from '../../engine/mutations';
import { locate, other, plainCard } from '../../engine/GameState';
import { sample } from '../../engine/rng';
import { RULES } from '../../engine/rules';

export const cardActions: ActionTable = {
  DRAW: {
    required: ['count'], optional: ['side', 'cardType'],
    run: (b, a, ctx) => {
      const p = a.side === 'enemy' ? other(ctx.owner) : ctx.owner;
      if (a.cardType) drawType(b, p, a.cardType, a.count ?? 1); else drawCards(b, p, a.count ?? 1);
    },
  },
  DISCARD: {
    required: ['side', 'count'],
    run: (b, a, ctx) => {
      const p = a.side === 'enemy' ? other(ctx.owner) : ctx.owner;
      const pl = b.s.players[p];
      for (const c of sample(b.s, pl.hand, a.count ?? 1)) {
        pl.hand = pl.hand.filter((x) => x.uid !== c.uid);
        pl.discard.push(plainCard(c));
        b.bus.emit({ type: 'DISCARD', player: p, cardId: c.cardId });
      }
    },
  },
  ADD_KREDIT: {
    required: ['amount'],
    run: (b, a, ctx) => {
      b.s.players[ctx.owner].kredit += a.amount ?? 0;
      b.bus.emit({ type: 'KREDIT', player: ctx.owner, amount: a.amount ?? 0 });
    },
  },
  /** 一般效果：降低手牌費用。PASSIVE：在場時降低費用（由 stats.ts 計算） */
  REDUCE_COST: {
    required: ['amount'], optional: ['scope', 'target'], targets: ['all'], passive: true,
    run: (b, a, ctx) => {
      const pl = b.s.players[ctx.owner];
      const picked = a.scope === 'random' ? sample(b.s, pl.hand, 1) : pl.hand;
      pl.hand = pl.hand.map((c) => (picked.includes(c) ? { ...c, costMod: c.costMod + (a.amount ?? 0) } : c));
      for (const c of picked) {
        b.bus.emit({ type: 'COST_REDUCED', player: ctx.owner, cardId: c.cardId, amount: a.amount ?? 0 });
      }
    },
  },
  COPY: {
    required: ['target'], optional: ['count'], targets: ['chosen', 'self', 'eventSource', 'eventTarget'],
    run: (b, a, ctx, targets) => {
      const hand = b.s.players[ctx.owner].hand;
      for (const t of targets()) {
        const cardId = locate(b.s, t)?.unit.cardId;
        for (let i = 0; cardId && i < (a.count ?? 1) && hand.length < RULES.handMax; i++) {
          hand.push(makeCard(b, cardId));
          b.bus.emit({ type: 'COPY', player: ctx.owner, cardId });
        }
      }
    },
  },
};
