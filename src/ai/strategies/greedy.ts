import { legalActions } from '../../engine/ActionValidator';
import { applyAction } from '../../engine/GameEngine';
import type { GameAction } from '../../engine/GameState';
import { evaluate } from '../ActionEvaluator';
import type { Strategy } from './strategy';

/** 只看一步：每個行動試一次，選分數最高的。noise 越大越常選錯，laziness 是提早結束回合的機率。 */
export const greedy = (noise: number, laziness: number): Strategy => ({ v, me, rnd }) => {
  const end: GameAction = { type: 'END_TURN', player: me };
  if (rnd() < laziness) return end;
  let best: GameAction = end, top = evaluate(v, me) + 0.05;
  for (const a of legalActions(v, me)) {
    if (a.type === 'END_TURN') continue;
    const r = applyAction(v.s, a, v.db);
    const score = evaluate({ s: r.state, db: v.db }, me) + (rnd() - 0.5) * noise;
    if (score > top) { top = score; best = a; }
  }
  return best;
};
