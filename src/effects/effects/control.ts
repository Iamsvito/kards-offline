import type { ActionTable } from '../EffectRegistry';
import { randomInt } from '../../engine/rng';

export const controlActions: ActionTable = {
  RANDOM_EFFECT: {
    required: ['options'],
    run: (b, a, ctx) => {
      const opts = a.options ?? [];
      const pick = opts[randomInt(b.s, opts.length)];
      if (pick) b.runActions(pick, ctx);
    },
  },
  /** 只有反制能用：取消觸發它的行動 */
  CANCEL: {
    required: [],
    run: (_b, _a, ctx) => { if (ctx.interrupt) ctx.interrupt.cancelled = true; },
  },
};
