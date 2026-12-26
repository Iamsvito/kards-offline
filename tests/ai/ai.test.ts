import { describe, expect, it } from 'vitest';
import { AIController, DIFFICULTIES } from '../../src/ai/AIController';
import { GameEngine } from '../../src/engine/GameEngine';
import { config, core, Table } from '../helpers';
import { aiGame } from './play';

describe('電腦對手', () => {
  it('四種難度都能打完整場，沒有任何行動被引擎拒絕，也能重播', () => {
    DIFFICULTIES.forEach((d, i) => {
      const cfg = config(i + 50, i, i + 1, ['plains', 'snow', 'city', 'jungle'][i]);
      const { g, rejected } = aiGame(cfg, [d, 'normal']);
      expect([d, rejected, g.state.phase]).toEqual([d, 0, 'ended']);
      expect(GameEngine.replay(cfg, g.actions, core).state).toEqual(g.state);
    });
  }, 120000);
  it('看不到的牌不會影響決定（不偷看）', () => {
    const cfg = config(5, 0, 3);
    const g = new GameEngine(cfg, core);
    for (const p of [0, 1] as const) g.dispatch({ type: 'MULLIGAN', player: p, uids: [] });
    const ai = new AIController(0, 'expert', core, 1), foe = new AIController(1, 'normal', core, 2);
    for (let i = 0; i < 60 && g.state.phase !== 'ended'; i++) {
      if (g.state.active === 0) {
        const p = g.state.players, swap = <T extends { cardId: string }>(xs: T[]): T[] => xs.map((c) => ({ ...c, cardId: 'uk_never' })), spent = Math.min(2, p[1].hand.length ? p[1].kredit : 0);
        const other = { ...g.state, rng: 123, players: [{ ...p[0], deck: [...p[0].deck].reverse() }, { ...p[1], kredit: p[1].kredit - spent, hand: swap(p[1].hand).map((c, k) => (k === 0 && spent ? { ...c, paid: (c.paid ?? 0) + spent } : c)), deck: swap(p[1].deck) }] as typeof p };
        expect(ai.next(other)).toEqual(ai.next(g.state));
      }
      g.dispatch((g.state.active === 0 ? ai : foe).next(g.state));
    }
  }, 60000);
  it('困難以上會找到分好幾步的致命一擊', () => {
    for (const d of ['hard', 'expert'] as const) {
      const t = new Table(); t.s.players[1].hq = 6; t.s.players[0].kredit = 6;
      t.put(0, 'tank'); t.put(0, 'tank'); t.put(0, 'inf', 'front'); t.put(1, 'zero');
      const ai = new AIController(0, d, t.db, 3);
      for (let i = 0; i < 10 && t.s.phase === 'main' && t.s.active === 0; i++) t.do(ai.next(t.s));
      expect([d, t.s.winner]).toEqual([d, 0]);
    }
  });
  it('難度有差別：普通贏簡單，困難贏普通', () => {
    const wins = (a: 'normal' | 'hard', b: 'easy' | 'normal', n: number) => { let w = 0; for (let i = 0; i < n; i++) { const me = (i % 2) as 0 | 1; const cfg = { ...config(300 + i, i % 5, i % 5), first: ((i >> 1) % 2) as 0 | 1 }; if (aiGame(cfg, me === 0 ? [a, b] : [b, a]).g.state.winner === me) w++; } return w / n; };
    expect(wins('normal', 'easy', 40)).toBeGreaterThan(0.7);
    expect(wins('hard', 'normal', 120)).toBeGreaterThan(0.55);
  }, 180000);
});
