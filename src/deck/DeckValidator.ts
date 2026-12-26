import type { CardDef } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { getHq, HQS, RULES } from '../engine/rules';
import { nations } from '../nations/NationRegistry';

export interface Deck {
  id: string;
  name: string;
  main: string;
  ally: string | null;
  hq: string;
  description?: string;
  cards: Record<string, number>;
}
export interface DeckReport { ok: boolean; errors: string[]; total: number; allyCount: number }

export const DECK_CARDS = RULES.deckSize - 1;
export const copyLimit = (c: CardDef): number => RULES.copyLimit[c.rarity];

/** 單張卡能不能放進這副牌組；張數以外的限制 */
export function cardFits(deck: Pick<Deck, 'main' | 'ally'>, c: CardDef): string | null {
  if (c.token) return `「${c.name}」是衍生單位，不能放進牌組`;
  if (c.status === 'DATA_READY') return `「${c.name}」的效果還沒完成，不能放進牌組`;
  if (c.nation !== deck.main && c.nation !== deck.ally) return `「${c.name}」不屬於這副牌組的國家`;
  return null;
}
export function validateDeck(d: Deck, db: CardDatabase): DeckReport {
  const errors: string[] = [];
  let total = 0, allyCount = 0;
  const main = nations.find(d.main);
  if (!main || main.role !== 'main') errors.push('請選擇主要國家');
  else if (d.ally !== null && !nations.alliesOf(d.main).some((n) => n.id === d.ally)) errors.push('盟國必須和主要國家同陣營');
  if (!HQS.some((h) => h.id === d.hq) || getHq(d.hq).nation !== d.main) errors.push('總部必須屬於主要國家');
  for (const [id, n] of Object.entries(d.cards)) {
    if (n === 0) continue;
    const c = db.find(id);
    if (!c) { errors.push(`找不到卡牌「${id}」`); total += n; continue; }
    if (!Number.isInteger(n) || n < 0) { errors.push(`「${c.name}」的張數不對`); continue; }
    total += n;
    if (c.nation !== d.main) allyCount += n;
    const why = cardFits(d, c);
    if (why) errors.push(why);
    if (n > copyLimit(c)) errors.push(`「${c.name}」最多放 ${copyLimit(c)} 張`);
  }
  if (allyCount > RULES.allyMax) errors.push(`盟國卡最多 ${RULES.allyMax} 張，現在有 ${allyCount} 張`);
  if (total < DECK_CARDS) errors.push(`還差 ${DECK_CARDS - total} 張`);
  if (total > DECK_CARDS) errors.push(`多了 ${total - DECK_CARDS} 張`);
  return { ok: errors.length === 0, errors, total, allyCount };
}
