import type { CardDatabase } from '../cards/CardDatabase';
import { isUnitType, type LineName } from '../cards/Card';
import { deployLineOf, validateAction } from '../engine/ActionValidator';
import { locate, other, type GameAction, type GameState, type PlayerId } from '../engine/GameState';
import { applyAction } from '../engine/GameEngine';
import { balancedSlot, guardSlot, lineLength } from '../engine/placement';
import { hashSeed, nextRandom } from '../engine/rng';
import { counterGuess, evaluate } from './ActionEvaluator';
import { beliefOf } from './Belief';
import { greedy } from './strategies/greedy';
import { planner } from './strategies/planner';
import type { Strategy } from './strategies/strategy';

export const DIFFICULTIES = ['easy', 'normal', 'hard', 'expert'] as const;
export type Difficulty = (typeof DIFFICULTIES)[number];
export const DIFFICULTY_INFO: Record<Difficulty, { name: string; text: string }> = {
  easy: { name: '簡單', text: '常常選錯，也會提早結束回合。' },
  normal: { name: '普通', text: '每一步都挑眼前最好的行動。' },
  hard: { name: '困難', text: '會先排好整個回合，也會找出致命一擊。' },
  expert: { name: '專家', text: '排好回合之後，還會先想你會怎麼回應。' },
};
const STRATEGIES: Record<Difficulty, Strategy> = {
  easy: greedy(9, 0.12),
  normal: greedy(0.8, 0),
  hard: planner({ width: 5, depth: 7, replies: 0 }),
  expert: planner({ width: 8, depth: 9, replies: 6 }),
};

/** 電腦對手。和人類玩家送出同一種行動，由同一個引擎檢查。 */
export class AIController {
  constructor(readonly player: PlayerId, readonly difficulty: Difficulty, private readonly db: CardDatabase, private readonly seed: number) {}

  mulligan(s: GameState): GameAction {
    const max = this.difficulty === 'easy' ? 99 : 4;
    return { type: 'MULLIGAN', player: this.player, uids: s.players[this.player].hand.filter((c) => this.db.get(c.cardId).cost > max).map((c) => c.uid) };
  }
  /** 守備單位緊貼總部，其他牌平均放在兩邊的外側 */
  private place(s: GameState, a: GameAction): GameAction {
    const v = { s, db: this.db };
    if (a.type === 'PLAY_CARD') {
      const c = s.players[this.player].hand.find((x) => x.uid === a.uid), def = c && this.db.get(c.cardId);
      if (def && JSON.stringify(def.effects ?? []).includes('"adjacent"')) return this.besideFriends(s, a, deployLineOf(v, this.player, def));
      return def && isUnitType(def.type) ? { ...a, at: (def.keywords?.guard ? guardSlot : balancedSlot)(s, this.player, deployLineOf(v, this.player, def)) } : a;
    }
    const u = a.type === 'MOVE' ? locate(s, a.uid)?.unit : undefined;
    return a.type === 'MOVE' && u ? { ...a, at: (u.keywords.guard ? guardSlot : balancedSlot)(s, this.player, 'front') } : a;
  }
  /** 會影響相鄰友軍的卡：每個位置試一次，選局面最好的 */
  private besideFriends(s: GameState, a: Extract<GameAction, { type: 'PLAY_CARD' }>, line: LineName): GameAction {
    const belief = beliefOf(s, this.player, this.db, this.seed);
    let best: GameAction = { ...a, at: balancedSlot(s, this.player, line) }, top = -Infinity;
    for (let at = 0; at <= lineLength(s, this.player, line); at++) {
      const r = applyAction(belief, { ...a, at }, this.db), score = evaluate({ s: r.state, db: this.db }, this.player);
      if (r.ok && score > top) { top = score; best = { ...a, at }; }
    }
    return best;
  }
  next(s: GameState): GameAction {
    if (s.phase === 'mulligan') return this.mulligan(s);
    const h = { rng: hashSeed(this.seed, s.turn * 97 + s.players[this.player].kredit * 7 + s.players[this.player].hand.length) };
    const belief = beliefOf(s, this.player, this.db, this.seed);
    const a = STRATEGIES[this.difficulty]({ v: { s: belief, db: this.db }, me: this.player, rnd: () => nextRandom(h), hiddenCounters: counterGuess(s, other(this.player)) });
    // 看不見的資訊不應該影響行動是否合法；真的不合法就結束回合，不繞過規則
    return validateAction({ s, db: this.db }, a) ? { type: 'END_TURN', player: this.player } : this.place(s, a);
  }
}
