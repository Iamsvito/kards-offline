import { isUnitType, type CardDef, type LineName } from '../cards/Card';
import { legalChoices } from '../effects/TargetSelector';
import type { View } from './Battle';
import { attackBlock, attackTargets, targetBlock } from './CombatResolver';
import { locate, unitsOf, type CardInstance, type GameAction, type PlayerId, type Ref } from './GameState';
import { frontOpenFor, supportOpenFor } from './mutations';
import { moveBlock } from './MovementResolver';
import { lineLength } from './placement';
import { RULES } from './rules';
import { cardCostOf } from './stats';

/** 不看目標，這張手牌現在能不能打出 */
export function playBlock(v: View, p: PlayerId, c: CardInstance): string | null {
  const def = v.db.get(c.cardId);
  if (c.paid !== undefined) return null; // 收回已經啟動的反制，隨時可以
  const cost = cardCostOf(v, p, c);
  if (v.s.players[p].kredit < cost) return `補給不足，需要 ${cost}`;
  if (isUnitType(def.type)) {
    if (!(def.keywords?.airborne && frontOpenFor(v, p)) && !supportOpenFor(v, p)) return `支援線已經滿了（最多 ${RULES.supportUnitSlots} 個單位）`;
  } else if (def.target && playChoices(v, p, def).length === 0) return '目前沒有可以選的目標';
  return null;
}
export function playChoices(v: View, p: PlayerId, def: CardDef): Ref[] {
  return def.target ? legalChoices(v, p, def.target) : [];
}

/** 這張單位卡現在會部署到哪一條線 */
export const deployLineOf = (v: View, p: PlayerId, def: CardDef): LineName => (def.keywords?.airborne && frontOpenFor(v, p) ? 'front' : 'support');
const badSlot = (v: View, p: PlayerId, line: LineName, at: number | undefined): string | null =>
  at === undefined || (Number.isInteger(at) && at >= 0 && at <= lineLength(v.s, p, line)) ? null : '沒有這個位置';

/** 唯一的行動檢查入口。合法回傳 null，不合法回傳給玩家看的原因。 */
export function validateAction(v: View, a: GameAction): string | null {
  const { s } = v;
  if (s.phase === 'ended') return '對局已經結束';
  if (a.type === 'CONCEDE') return null;
  if (a.type === 'MULLIGAN') {
    if (s.phase !== 'mulligan') return '現在不能換牌';
    if (s.players[a.player].mulliganed) return '已經換過牌了';
    if (new Set(a.uids).size !== a.uids.length) return '換牌清單重複';
    return a.uids.every((id) => s.players[a.player].hand.some((c) => c.uid === id)) ? null : '換牌清單裡有不在手上的牌';
  }
  if (s.phase !== 'main') return '還在換牌階段';
  if (s.active !== a.player) return '還沒輪到你';
  switch (a.type) {
    case 'END_TURN': return null;
    case 'PLAY_CARD': {
      const c = s.players[a.player].hand.find((x) => x.uid === a.uid);
      if (!c) return '手上沒有這張牌';
      const def = v.db.get(c.cardId);
      const block = playBlock(v, a.player, c) ?? (isUnitType(def.type) ? badSlot(v, a.player, deployLineOf(v, a.player, def), a.at) : a.at === undefined ? null : '這張牌不用選位置');
      if (block) return block;
      const choices = playChoices(v, a.player, def);
      if (choices.length === 0) return a.target === undefined ? null : '這張牌不需要選目標';
      if (a.target === undefined) return '請選擇目標';
      return choices.includes(a.target) ? null : '不能選這個目標';
    }
    case 'MOVE': case 'ATTACK': {
      const at = locate(s, a.uid);
      if (!at) return '找不到這個單位';
      if (at.owner !== a.player) return '不能指揮敵方單位';
      if (a.type === 'MOVE') return moveBlock(v, at.unit) ?? badSlot(v, a.player, 'front', a.at);
      return attackBlock(v, at.unit) ?? targetBlock(v, at.unit, a.target);
    }
  }
}

/** 列出目前所有合法行動。電腦對手和介面提示共用。投降和收回反制也合法，但不列出來。 */
export function legalActions(v: View, p: PlayerId): GameAction[] {
  if (v.s.phase !== 'main' || v.s.active !== p) return [];
  const out: GameAction[] = [];
  for (const c of v.s.players[p].hand) {
    if (c.paid !== undefined || playBlock(v, p, c)) continue;
    const choices = playChoices(v, p, v.db.get(c.cardId));
    if (choices.length === 0) out.push({ type: 'PLAY_CARD', player: p, uid: c.uid });
    else for (const target of choices) out.push({ type: 'PLAY_CARD', player: p, uid: c.uid, target });
  }
  for (const u of unitsOf(v.s, p)) {
    if (!moveBlock(v, u)) out.push({ type: 'MOVE', player: p, uid: u.uid });
    if (!attackBlock(v, u)) for (const target of attackTargets(v, u)) out.push({ type: 'ATTACK', player: p, uid: u.uid, target });
  }
  out.push({ type: 'END_TURN', player: p });
  return out;
}
