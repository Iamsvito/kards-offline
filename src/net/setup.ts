import type { CardDef, EffectAction } from '../cards/Card';
import type { CardDatabase } from '../cards/CardDatabase';
import { customCardsOf } from '../cards/links';
import { validateDeck, type Deck } from '../deck/DeckValidator';
import { DEFAULT_TERRAIN } from '../engine/rules';
import { buildPack, readPack, type Pack } from '../media/pack';
import type { LibraryItem } from '../media/types';
import { hashText, type Entrant, type MatchSetup } from './protocol';

export const MAX_PACK_CHARS = 30_000_000;
export function makeEntrant(name: string, deck: Deck, db: CardDatabase, core: CardDatabase, library: LibraryItem[]): Entrant {
  const { description: _, ...plain } = deck;
  return { name: name.trim().slice(0, 24) || '玩家', deck: plain, pack: buildPack(deck.name, customCardsOf(deck, db, core), library, false) };
}

const same = (a: unknown, b: unknown): boolean => { const clean = (x: unknown): string => { const { updatedAt: _, ...r } = x as { updatedAt?: number }; return JSON.stringify(r); }; return clean(a) === clean(b); };
type Ided = { id: string };
/** 兩邊可能有代號一樣、內容不同的卡（例如從同一包匯入後各自改過），把客人那份換個代號 */
function renames(host: Ided[], guest: Ided[], prefix: string): Map<string, string> {
  const mine = new Map(host.map((x) => [x.id, x])), out = new Map<string, string>();
  for (const g of guest) { const h = mine.get(g.id); if (h && !same(h, g)) out.set(g.id, `${prefix}${hashText(g.id + JSON.stringify(g))}`); }
  return out;
}
export function mergeEntrants(host: Entrant, guest: Entrant): { pack: Pack; decks: [Deck, Deck] } {
  const items = renames(host.pack.items as Ided[], guest.pack.items as Ided[], 'u_r'), item = (id: string): string => items.get(id) ?? id;
  const relook = (c: CardDef): CardDef => {
    if (!c.look || !items.size) return c;
    const map = (m: Partial<Record<string, string>> | undefined): object | undefined => m && Object.fromEntries(Object.entries(m).map(([k, v]) => [k, item(v as string)]));
    const sounds = map(c.look.sounds), fx = map(c.look.fx);
    return { ...c, look: { ...(c.look.style ? { style: item(c.look.style) } : {}), ...(sounds ? { sounds } : {}), ...(fx ? { fx } : {}) } };
  };
  const looked = guest.pack.cards.map(relook), cards = renames(host.pack.cards, looked, 'r_'), card = (id: string): string => cards.get(id) ?? id;
  const act = (a: EffectAction): EffectAction => ({ ...a, ...(a.cardId ? { cardId: card(a.cardId) } : {}), ...(a.options ? { options: a.options.map((o) => o.map(act)) } : {}) });
  const theirs = looked.map((c): CardDef => ({ ...c, id: card(c.id), ...(c.effects ? { effects: c.effects.map((e) => ({ ...e, actions: e.actions.map(act) })) } : {}) }));
  const uniq = <T extends Ided>(list: T[]): T[] => [...new Map(list.map((x) => [x.id, x])).values()];
  return {
    pack: { ...host.pack, name: '連線對戰', cards: uniq([...host.pack.cards, ...theirs]), items: uniq([...(host.pack.items as Ided[]), ...(guest.pack.items as Ided[]).map((i) => ({ ...i, id: item(i.id) }))]) },
    decks: [host.deck, { ...guest.deck, cards: Object.fromEntries(Object.entries(guest.deck.cards).map(([id, n]) => [card(id), n])) }],
  };
}
/** 進場資料合不合格；回傳原因，null 代表可以 */
export function whyBadEntrant(e: Entrant, core: CardDatabase): string | null {
  if (JSON.stringify(e.pack).length > MAX_PACK_CHARS) return '這副牌附帶的圖片和聲音太大，請換小一點的聲音檔';
  const r = readPack(e.pack, core);
  if (r.errors[0]) return r.errors[0];
  const report = validateDeck({ ...e.deck, id: 'x' }, core.with(r.cards));
  return report.ok ? null : `牌組不合規則：${report.errors[0] ?? ''}`;
}
export interface OpenedMatch { db: CardDatabase; cards: CardDef[]; items: LibraryItem[] }
/** 雙方都用這個方式打開同一份設定，所以卡牌資料一定相同 */
export function openMatch(m: MatchSetup, core: CardDatabase): OpenedMatch {
  const r = readPack(m.pack, core);
  if (r.errors[0]) throw new Error(r.errors[0]);
  const db = core.with(r.cards);
  for (const d of m.config.decks) for (const id of Object.keys(d.cards)) if (!db.has(id)) throw new Error('對方的牌組有不認得的卡');
  return { db, cards: r.cards, items: r.items };
}
export function makeSetup(host: Entrant, guest: Entrant, rnd: () => number = Math.random): MatchSetup {
  const { pack, decks } = mergeEntrants(host, guest), side = (d: Deck) => ({ hq: d.hq, cards: d.cards });
  return {
    id: `m${hashText(`${Date.now()}${rnd()}${rnd()}`)}${Math.floor(rnd() * 1e9).toString(36)}`, startedAt: Date.now(), names: [host.name, guest.name === host.name ? `${guest.name}（客）` : guest.name], pack,
    config: { seed: Math.floor(rnd() * 1e9), terrain: DEFAULT_TERRAIN, decks: [side(decks[0]), side(decks[1])], first: rnd() < 0.5 ? 0 : 1 },
  };
}
