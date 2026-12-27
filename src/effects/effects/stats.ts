import type { ActionTable } from '../EffectRegistry';
import { changeStats, removeKeyword, setKeyword } from '../../engine/mutations';
import { locate } from '../../engine/GameState';
import { UNIT_TARGETS } from './damage';

export const statActions: ActionTable = {
  BUFF: {
    required: ['target', 'attack', 'defense'], optional: ['duration'], targets: [...UNIT_TARGETS], passive: true,
    run: (b, a, _ctx, targets) => { for (const t of targets()) changeStats(b, t, a.attack ?? 0, a.defense ?? 0, a.duration === 'turn'); },
  },
  DEBUFF: {
    required: ['target', 'attack', 'defense'], optional: ['duration'], targets: [...UNIT_TARGETS],
    run: (b, a, _ctx, targets) => { for (const t of targets()) changeStats(b, t, -(a.attack ?? 0), -(a.defense ?? 0), a.duration === 'turn'); },
  },
  SET_KEYWORD: {
    required: ['target', 'keyword'], optional: ['value'], targets: [...UNIT_TARGETS],
    run: (b, a, _ctx, targets) => { if (a.keyword) for (const t of targets()) setKeyword(b, t, a.keyword, a.value ?? 1); },
  },
  REMOVE_KEYWORD: {
    required: ['target', 'keyword'], targets: [...UNIT_TARGETS],
    run: (b, a, _ctx, targets) => { if (a.keyword) for (const t of targets()) removeKeyword(b, t, a.keyword); },
  },
  READY: {
    required: ['target'], targets: [...UNIT_TARGETS],
    run: (b, _a, _ctx, targets) => {
      for (const t of targets()) {
        const u = locate(b.s, t)?.unit;
        if (!u) continue;
        u.sick = false; u.moved = false; u.attacks = 0; u.pinned = 0;
        b.bus.emit({ type: 'READY', player: u.owner, target: t, targetCardId: u.cardId });
      }
    },
  },
  /** 壓制：到擁有者的下個回合結束前，不能移動和攻擊；照樣會反擊、守備和攔截 */
  SUPPRESS: {
    required: ['target'], targets: [...UNIT_TARGETS],
    run: (b, _a, _ctx, targets) => {
      for (const t of targets()) {
        const u = locate(b.s, t)?.unit;
        if (!u) continue;
        u.pinned = Math.max(u.pinned, b.s.turn + (u.owner === b.s.active ? 2 : 1));
        b.bus.emit({ type: 'SUPPRESSED', player: u.owner, target: t, targetCardId: u.cardId });
      }
    },
  },
};
