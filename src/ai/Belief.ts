import type { CardDatabase } from '../cards/CardDatabase';
import { cloneState, other, publicKredit, type CardInstance, type GameState, type PlayerId } from '../engine/GameState';
import { hashSeed, shuffle } from '../engine/rng';

/** 看不到的牌用這張代替；它只是一張普通的衍生單位 */
const UNKNOWN = 'tk_res';

/**
 * 電腦對手眼中的局面。它只知道人類玩家也看得到的事：
 * 對手的手牌和牌庫只剩張數，有沒有啟動反制也不知道，自己的牌庫順序和之後的亂數也不知道。
 */
export function beliefOf(s: GameState, me: PlayerId, db: CardDatabase, seed: number): GameState {
  if (!db.has(UNKNOWN)) throw new Error(`卡牌資料庫缺少 ${UNKNOWN}`);
  const b = cloneState(s);
  const foe = b.players[other(me)];
  const hide = (c: CardInstance): CardInstance => ({ uid: c.uid, cardId: UNKNOWN, costMod: 0 });
  // 啟動反制花掉的補給對手看不到，先加回去再把手牌換掉
  foe.kredit = publicKredit(foe);
  foe.hand = foe.hand.map(hide);
  foe.deck = foe.deck.map(hide);
  b.rng = hashSeed(seed, s.turn * 1000 + s.players[me].kredit);
  const mine = b.players[me];
  // 先照代號排好再洗，洗牌結果才不會洩漏真正的順序
  mine.deck = shuffle(b, [...mine.deck].sort((x, y) => x.uid.localeCompare(y.uid)));
  return b;
}
