import type { CardDef } from './Card';
import type { CardDatabase } from './CardDatabase';

/** 卡牌會叫出或變成的其他卡 */
export const cardLinks = (c: CardDef): string[] => {
  const walk = (list: NonNullable<CardDef['effects']>[number]['actions']): string[] => list.flatMap((a) => [...(a.cardId ? [a.cardId] : []), ...(a.options ?? []).flatMap(walk)]);
  return (c.effects ?? []).flatMap((e) => walk(e.actions));
};
/** 這副牌用到的自製卡，包含它們會叫出來的卡 */
export function customCardsOf(deck: { cards: Record<string, number> }, db: CardDatabase, core: CardDatabase): CardDef[] {
  const out = new Map<string, CardDef>(), todo = Object.keys(deck.cards).filter((id) => deck.cards[id]);
  for (let id = todo.pop(); id !== undefined; id = todo.pop()) { const c = db.find(id); if (!c || out.has(id) || core.has(id)) continue; out.set(id, c); todo.push(...cardLinks(c)); }
  return [...out.values()];
}
