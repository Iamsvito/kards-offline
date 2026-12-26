import { writeSync } from 'node:fs';
import { it } from 'vitest';
import type { Difficulty } from '../../src/ai/AIController';
import { aiGame } from '../ai/play';
import { config } from '../helpers';

/** 難度報告：高一級的電腦對低一級的勝率 */
it('難度報告', () => {
  const n = Number(process.env.GAMES ?? 200);
  for (const [a, b] of [['normal', 'easy'], ['hard', 'normal'], ['expert', 'hard']] as Array<[Difficulty, Difficulty]>) {
    let w = 0;
    for (let i = 0; i < n; i++) { const me = (i % 2) as 0 | 1, cfg = { ...config(900 + i, i % 5, i % 5), first: ((i >> 1) % 2) as 0 | 1 }; if (aiGame(cfg, me === 0 ? [a, b] : [b, a]).g.state.winner === me) w++; }
    writeSync(1, `${a} 對 ${b}：${((w / n) * 100).toFixed(1)}%\n`);
  }
});
