import type { CardDef } from '../cards/Card';
import { CARD_TYPES, RARITIES } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { effectText, keywordLabels } from '../cards/describe';
import { HQS, RULES } from '../engine/rules';
import { nations } from '../nations/NationRegistry';
import { cardFits, copyLimit, DECK_CARDS, validateDeck, type Deck } from './DeckValidator';
import presets from '../../data/decks/presets.json';

export const PRESET_DECKS = presets.decks as unknown as Deck[];
export const newDeckId = (): string => `deck-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;

/** 牌組編輯：每個操作都回傳新的牌組，介面和測試共用。 */
export function emptyDeck(main: string, id = newDeckId()): Deck {
  const hq = HQS.find((h) => h.nation === main);
  if (!hq) throw new Error(`${main} 沒有總部`);
  return { id, name: `${nations.get(main).name}牌組`, main, ally: null, hq: hq.id, cards: {} };
}
export function addCard(d: Deck, id: string, db: CardDatabase): { deck: Deck; reason: string | null } {
  const c = db.get(id), n = d.cards[id] ?? 0;
  const report = validateDeck(d, db);
  const reason = cardFits(d, c)
    ?? (n >= copyLimit(c) ? `「${c.name}」最多放 ${copyLimit(c)} 張` : null)
    ?? (report.total >= DECK_CARDS ? `牌組已經有 ${DECK_CARDS} 張卡` : null)
    ?? (c.nation !== d.main && report.allyCount >= RULES.allyMax ? `盟國卡最多 ${RULES.allyMax} 張` : null);
  return reason ? { deck: d, reason } : { deck: { ...d, cards: { ...d.cards, [id]: n + 1 } }, reason: null };
}
export function removeCard(d: Deck, id: string): Deck {
  const cards = { ...d.cards }, n = (cards[id] ?? 0) - 1;
  if (n > 0) cards[id] = n; else delete cards[id];
  return { ...d, cards };
}
/** 換盟國時，原本盟國的卡會一起拿掉 */
export function setAlly(d: Deck, ally: string | null, db: CardDatabase): Deck {
  const cards = Object.fromEntries(Object.entries(d.cards).filter(([id]) => { const n = db.find(id)?.nation; return n === d.main || n === ally; }));
  return { ...d, ally, cards };
}
export const duplicateDeck = (d: Deck): Deck => ({ ...d, id: newDeckId(), name: `${d.name} 複本`.slice(0, 24), cards: { ...d.cards } });

/** 用合法的卡把牌組補滿，便宜的卡優先，讓費用分布不會太重 */
export function autoFill(d: Deck, db: CardDatabase): Deck {
  let deck = d;
  const pool = db.collectible().filter((c) => !cardFits(d, c)).sort((a, b) => Math.abs(a.cost - 3) - Math.abs(b.cost - 3) || a.id.localeCompare(b.id));
  for (let round = 1; round <= 3; round++)
    for (const c of pool) if ((deck.cards[c.id] ?? 0) < round) deck = addCard(deck, c.id, db).deck;
  return deck;
}

/** 用工坊的卡組一副能打的牌：挑能放進最多張的國家組合，剩下用內建卡補滿 */
export function deckFromCards(cards: CardDef[], db: CardDatabase, id = newDeckId()): Deck | null {
  const usable = cards.filter((c) => !c.token && c.status !== 'DATA_READY');
  const count = (n: string): number => usable.filter((c) => c.nation === n).reduce((a, c) => a + copyLimit(c), 0);
  let best: { main: string; ally: string | null; n: number } | null = null;
  for (const m of nations.mains()) for (const ally of [null, ...nations.alliesOf(m.id).map((n) => n.id)]) {
    const n = Math.min(DECK_CARDS, count(m.id)) + (ally ? Math.min(RULES.allyMax, count(ally)) : 0);
    if (n > (best?.n ?? 0)) best = { main: m.id, ally, n };
  }
  if (!best) return null;
  let deck: Deck = { ...emptyDeck(best.main, id), name: '我的手繪牌組', ally: best.ally };
  for (let round = 1; round <= 3; round++) for (const c of usable) if (!cardFits(deck, c) && (deck.cards[c.id] ?? 0) < round) deck = addCard(deck, c.id, db).deck;
  return autoFill(deck, db);
}

export interface CardQuery {
  text?: string; nations?: string[]; types?: string[]; cost?: number | null; rarity?: string | null; set?: string | null; status?: string | null;
  /** 連歷史介紹和小故事一起搜尋。圖鑑用；編牌組時只找會影響打法的文字 */
  searchFlavor?: boolean;
  sort?: 'cost' | 'nation' | 'type' | 'rarity';
}
/** 搜尋字用空白分開時，每一段都要找得到 */
export function queryCards(db: CardDatabase, q: CardQuery): CardDef[] {
  const words = q.text?.toLowerCase().split(/\s+/).filter(Boolean) ?? [];
  const matches = (c: CardDef): boolean => { const all = [c.id, c.name, ...keywordLabels(c), effectText(c, db), ...(q.searchFlavor && c.flavor ? [c.flavor] : [])].join('\n').toLowerCase(); return words.every((w) => all.includes(w)); };
  const order = nations.all().map((n) => n.id);
  const keys: Record<NonNullable<CardQuery['sort']>, (c: CardDef) => number> = {
    cost: (c) => c.cost, nation: (c) => order.indexOf(c.nation), type: (c) => CARD_TYPES.indexOf(c.type), rarity: (c) => -RARITIES.indexOf(c.rarity),
  };
  const key = keys[q.sort ?? 'cost'];
  // 自己工坊的卡放上 GitHub 後會再同步回來一張（代號多 s_），清單只列自己的那張
  return db.collectible().filter((c) => !(c.id.startsWith('s_') && db.has(c.id.slice(2)))
    && (!q.nations?.length || q.nations.includes(c.nation)) && (!q.types?.length || q.types.includes(c.type)) && (!q.rarity || c.rarity === q.rarity)
    && (q.cost === undefined || q.cost === null || (q.cost >= 7 ? c.cost >= 7 : c.cost === q.cost))
    && (!q.set || c.set === q.set) && (!q.status || c.status === q.status) && (!words.length || matches(c)),
  ).sort((a, b) => key(a) - key(b) || a.cost - b.cost || a.id.localeCompare(b.id));
}

/* ---------- 牌組代碼：PG1. 開頭，內容是 JSON 的 base64url ---------- */
const PREFIX = 'PG1.';
export function exportDeck(d: Deck): string {
  const body = JSON.stringify([d.name, d.main, d.ally, d.hq, Object.entries(d.cards)]);
  const bin = String.fromCharCode(...new TextEncoder().encode(body));
  return PREFIX + btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
export function importDeck(code: string): Deck | null {
  const s = code.replace(/\s+/g, '');
  if (!s.startsWith(PREFIX)) return null;
  try {
    const bytes = Uint8Array.from(atob(s.slice(PREFIX.length).replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    const raw = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
    if (!Array.isArray(raw)) return null;
    const [name, main, ally, hq, list] = raw as unknown[];
    if (typeof name !== 'string' || typeof main !== 'string' || typeof hq !== 'string' || !(ally === null || typeof ally === 'string') || !Array.isArray(list)) return null;
    if (!nations.has(main) || !HQS.some((h) => h.id === hq)) return null;
    const cards: Record<string, number> = {};
    for (const e of list as unknown[]) {
      if (!Array.isArray(e) || typeof e[0] !== 'string' || !Number.isInteger(e[1]) || e[1] < 1 || e[1] > DECK_CARDS) return null;
      cards[e[0]] = e[1] as number;
    }
    return { id: newDeckId(), name: name.slice(0, 24), main, ally, hq, cards };
  } catch { return null; }
}
