import type { CSSProperties } from 'react';
import type { CardDatabase } from '../../cards/CardDatabase';
import { playBlock } from '../../engine/ActionValidator';
import type { GameState, PlayerId } from '../../engine/GameState';
import { cardCostOf } from '../../engine/stats';
import { CardView } from '../Card/CardView';

export function Hand({ state, db, player, selected, interactive }: { state: GameState; db: CardDatabase; player: PlayerId; selected: string | null; interactive: boolean }) {
  const hand = state.players[player].hand;
  return (
    <div className="hand" role="group" aria-label={`手牌 ${hand.length} 張`} style={{ '--n': Math.max(1, hand.length) } as CSSProperties}>
      {hand.map((c) => {
        const block = interactive ? playBlock({ s: state, db }, player, c) : null;
        return (
          <button type="button" key={c.uid} className={`hand-card${selected === c.uid ? ' selected' : ''}${interactive && !block ? ' playable' : ''}${c.paid !== undefined ? ' armed' : ''}`} data-ref={`hand:${c.uid}`} data-drag={`hand:${c.uid}`}
            aria-label={`${db.get(c.cardId).name}，費用 ${cardCostOf({ s: state, db }, player, c)}${c.paid !== undefined ? '，已啟動' : ''}${block ? `，${block}` : ''}`}>
            {c.paid !== undefined && <span className="armed-tag">已啟動</span>}
            <CardView card={db.get(c.cardId)} db={db} size="sm" cost={cardCostOf({ s: state, db }, player, c)} />
          </button>
        );
      })}
    </div>
  );
}
