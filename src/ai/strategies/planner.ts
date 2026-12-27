import { legalActions } from '../../engine/ActionValidator';
import { applyAction } from '../../engine/GameEngine';
import { other, type GameAction, type GameState } from '../../engine/GameState';
import { counterRisk, evaluate } from '../ActionEvaluator';
import type { Strategy } from './strategy';

interface Node { s: GameState; first: GameAction | null; score: number }
export interface PlannerOptions {
  /** 每一層保留幾個局面、最多往下看幾步 */
  width: number; depth: number;
  /** 最後拿幾個方案去模擬對手的回應；0 代表不模擬 */
  replies: number;
}
/** 局面指紋：不同順序走到同一個局面只留一個 */
const key = (s: GameState): string => {
  const u = (x: GameState['front']['units']): string => x.map((c) => `${c.uid}${c.damage}/${c.attack}${c.tempAttack}${c.moved ? 'm' : ''}${c.attacks}${c.pinned ? `p${c.pinned}` : ''}`).sort().join();
  return s.players.map((p) => `${p.hq}|${p.kredit}|${p.hand.length}|${p.hand.filter((c) => c.paid !== undefined).length}|${u(p.support)}`).join('#') + u(s.front.units) + String(s.front.owner);
};

/** 往下排好幾步的搜尋（beam search），會自己找到可以分幾步完成的致命一擊 */
export const planner = (o: PlannerOptions): Strategy => ({ v, me, hiddenCounters }) => {
  const { db } = v;
  const end: GameAction = { type: 'END_TURN', player: me };
  const root: Node = { s: v.s, first: null, score: evaluate(v, me) };
  let beam = [root];
  const plans: Node[] = [root];
  const seen = new Set<string>();
  for (let d = 0; d < o.depth && beam.length; d++) {
    const next: Node[] = [];
    for (const n of beam) for (const a of legalActions({ s: n.s, db }, me)) {
      if (a.type === 'END_TURN') continue;
      const { state } = applyAction(n.s, a, db);
      const k = key(state);
      if (seen.has(k)) continue;
      seen.add(k);
      const node: Node = { s: state, first: n.first ?? a, score: evaluate({ s: state, db }, me) - (n.first ? 0 : counterRisk(v, a, hiddenCounters)) };
      if (state.phase === 'ended' && state.winner === me) return node.first ?? end;
      next.push(node);
    }
    next.sort((x, y) => y.score - x.score);
    beam = next.slice(0, o.width);
    plans.push(...beam);
  }
  plans.sort((x, y) => y.score - x.score);
  if (!o.replies) return plans[0]?.first ?? end;
  let best = plans[0], top = -Infinity;
  for (const p of plans.slice(0, o.replies)) {
    const score = p.score * 0.4 + afterReply(p.s, me, db) * 0.6;
    if (score > top) { top = score; best = p; }
  }
  return best?.first ?? end;
};
/** 結束回合，讓對手用場上的單位貪心地回應，再看局面 */
function afterReply(s0: GameState, me: 0 | 1, db: Parameters<typeof applyAction>[2]): number {
  if (s0.phase === 'ended') return evaluate({ s: s0, db }, me);
  const foe = other(me);
  let s = applyAction(s0, { type: 'END_TURN', player: me }, db).state;
  for (let i = 0; i < 8 && s.phase === 'main'; i++) {
    let best: GameState | null = null, top = evaluate({ s, db }, foe) + 0.05;
    for (const a of legalActions({ s, db }, foe)) {
      if (a.type !== 'ATTACK' && a.type !== 'MOVE') continue;
      const n = applyAction(s, a, db).state, score = evaluate({ s: n, db }, foe);
      if (score > top) { top = score; best = n; }
    }
    if (!best) break;
    s = best;
  }
  return evaluate({ s, db }, me);
}
