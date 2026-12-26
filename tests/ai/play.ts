import { AIController, type Difficulty } from '../../src/ai/AIController';
import { GameEngine, type MatchConfig } from '../../src/engine/GameEngine';
import { core } from '../helpers';

export function aiGame(cfg: MatchConfig, levels: [Difficulty, Difficulty]) {
  const g = new GameEngine(cfg, core);
  const ai = [new AIController(0, levels[0], core, cfg.seed + 11), new AIController(1, levels[1], core, cfg.seed + 22)] as const;
  let rejected = 0, slowest = 0;
  for (const p of [0, 1] as const) if (!g.dispatch(ai[p].next(g.state)).ok) rejected++;
  for (let i = 0; i < 5000 && g.state.phase !== 'ended'; i++) {
    const t = performance.now();
    const a = ai[g.state.active].next(g.state);
    slowest = Math.max(slowest, performance.now() - t);
    if (!g.dispatch(a).ok) { rejected++; break; }
  }
  return { g, rejected, slowest };
}
