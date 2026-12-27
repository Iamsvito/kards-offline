import type { ActionTable } from '../EffectRegistry';
import { dealDamage, heal } from '../../engine/mutations';
import { hqOwner, locate } from '../../engine/GameState';

export const UNIT_TARGETS = ['chosen', 'self', 'eventSource', 'eventTarget', 'adjacent', 'all', 'random'] as const;

export const damageActions: ActionTable = {
  DAMAGE: {
    required: ['target', 'amount'], optional: ['repeat'], targets: [...UNIT_TARGETS, 'hq'],
    run: (b, a, ctx, targets) => {
      // 重複傷害每一次都重新選目標
      for (let i = 0; i < (a.repeat ?? 1); i++) for (const t of targets()) dealDamage(b, t, a.amount ?? 0, ctx.self?.uid);
    },
  },
  HEAL: {
    required: ['target', 'amount'], targets: [...UNIT_TARGETS, 'hq'],
    run: (b, a, _ctx, targets) => { for (const t of targets()) heal(b, t, a.amount ?? 0); },
  },
  DESTROY: {
    required: ['target'], targets: [...UNIT_TARGETS],
    run: (b, _a, _ctx, targets) => {
      for (const t of targets()) {
        const u = hqOwner(t) === null ? locate(b.s, t)?.unit : undefined;
        if (u) u.damage = u.maxDefense;
      }
    },
  },
};
