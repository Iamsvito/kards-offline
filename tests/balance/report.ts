import { writeSync } from 'node:fs';
import { it } from 'vitest';
import type { Difficulty } from '../../src/ai/AIController';
import { PRESET_DECKS } from '../../src/deck/DeckBuilder';
import { aiGame } from '../ai/play';
import { config } from '../helpers';

/** 平衡報告：每一對牌組互打，算先攻勝率和各牌組勝率。用 GAMES、LEVEL 環境變數調整。 */
it('平衡報告', () => {
  const games = Number(process.env.GAMES ?? 6), level = (process.env.LEVEL ?? 'normal') as Difficulty;
  const win = PRESET_DECKS.map(() => 0), played = PRESET_DECKS.map(() => 0);
  let first = 0, total = 0, draws = 0, turns = 0, slow = 0;
  for (let a = 0; a < PRESET_DECKS.length; a++) for (let b = 0; b < PRESET_DECKS.length; b++) for (let i = 0; i < games; i++) {
    if (a === b) continue;
    const { g, slowest } = aiGame({ ...config(total * 7 + 1, a, b), first: (i % 2) as 0 | 1 }, [level, level]);
    total++; turns += g.state.turn; slow = Math.max(slow, slowest); played[a]!++; played[b]!++;
    const w = g.state.winner;
    if (w === 'draw' || w === null) { draws++; continue; }
    win[w === 0 ? a : b]!++; if (w === g.state.first) first++;
  }
  const pct = (x: number, n: number) => `${((x / n) * 100).toFixed(1)}%`;
  writeSync(1, `${level}：${total} 場，先攻勝率 ${pct(first, total - draws)}，平手 ${draws}，平均 ${(turns / total).toFixed(1)} 回合（雙方合計），最慢一步 ${slow.toFixed(0)} ms` + '\n');
  PRESET_DECKS.forEach((d, i) => writeSync(1, `${d.name}　${pct(win[i]!, played[i]!)}\n`));
});
