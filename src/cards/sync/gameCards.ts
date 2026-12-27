import { CARD_TYPES, isUnitType, RARITIES, type CardDef, type CardLook, type CardType, type EffectAction, type KeywordMap, type Rarity } from '../Card';
import type { CardDatabase } from '../CardDatabase';
import { validateCard } from '../CardValidator';
import { isKeyword } from '../../engine/keywords';
import { isImage } from '../../media/validate';
import { nations } from '../../nations/NationRegistry';
import { fingerprint } from './hash';
import type { CardRules, SourceCard } from './types';

/**
 * 收到資料不等於做好效果。這裡判斷每張同步來的卡能不能用，並換成引擎看得懂的卡。
 * DATA_IMPORTED：基本資料就不合用（例如沒有這個國家），不會出現在遊戲裡。
 * EFFECT_UNMAPPED：看得到，但效果沒做，不能放進牌組。
 */
export const EFFECT_STATUSES = ['DATA_IMPORTED', 'EFFECT_UNMAPPED', 'EFFECT_IMPLEMENTED', 'EFFECT_TESTED', 'VERIFIED'] as const;
export type EffectStatus = (typeof EFFECT_STATUSES)[number];
export const EFFECT_STATUS_NAMES: Record<EffectStatus, string> = {
  DATA_IMPORTED: '只有資料，不能用', EFFECT_UNMAPPED: '效果還沒做', EFFECT_IMPLEMENTED: '效果可執行', EFFECT_TESTED: '通過自動測試', VERIFIED: '人工確認過',
};
/** 人工寫的效果對應，放在 data/effects/mappings.json。同步只會讀，不會改。 */
export interface EffectMapping extends CardRules {
  /** 寫這份對應時看到的說明；來源改了說明，對應就要重新確認 */
  forDescription: string;
  status: 'EFFECT_IMPLEMENTED' | 'EFFECT_TESTED' | 'VERIFIED';
  keywords?: KeywordMap;
  /** 本機佔位圖，優先於來源的圖 */
  art?: string;
  note?: string;
}
export type EffectMappings = Record<string, EffectMapping>;
export interface GameCard { source: SourceCard; card: CardDef | null; status: EffectStatus; missing: string[] }

const TO_CARD = { DATA_IMPORTED: 'DATA_READY', EFFECT_UNMAPPED: 'DATA_READY', EFFECT_IMPLEMENTED: 'EFFECT_IMPLEMENTED', EFFECT_TESTED: 'TESTED', VERIFIED: 'VERIFIED' } as const;
/** 遊戲裡的代號加上 s_，不會和內建卡或自製卡撞到 */
export function gameId(cardId: string): string {
  const slug = cardId.toLowerCase().replace(/[^a-z0-9_]/g, '_');
  return slug === cardId && slug.length <= 38 ? `s_${slug}` : `s_${slug.slice(0, 22)}_${fingerprint(cardId)}`;
}
/** 效果裡叫出的同一份目錄裡的卡，代號也要跟著換 */
function relink(r: CardRules, ids: ReadonlySet<string>): CardRules {
  const act = (a: EffectAction): EffectAction => ({ ...a, ...(a.cardId && ids.has(a.cardId) ? { cardId: gameId(a.cardId) } : {}), ...(a.options ? { options: a.options.map((o) => o.map(act)) } : {}) });
  return r.effects ? { ...r, effects: r.effects.map((e) => (Array.isArray(e?.actions) ? { ...e, actions: e.actions.map(act) } : e)) } : r;
}

export function toGameCards(cards: readonly SourceCard[], mappings: EffectMappings, core: CardDatabase): GameCard[] {
  const ids = new Set(cards.map((c) => c.cardId));
  const drafts = cards.map((c): GameCard => (core.has(c.cardId) ? { source: c, card: null, status: 'DATA_IMPORTED', missing: ['代號和內建卡重複'] } : draft(c, mappings[c.cardId], ids)));
  const known = core.with(drafts.flatMap((d) => (d.card ? [d.card] : [])));
  return drafts.map((d): GameCard => {
    if (!d.card || d.status === 'EFFECT_UNMAPPED') return d;
    let why: string[];
    // 來源的效果是外來資料，形狀可能完全不對
    try { why = validateCard(d.card, known); } catch { why = ['效果的格式不對']; }
    return why.length ? unmapped(d.source, d.card, why) : d;
  });
}
function unmapped(source: SourceCard, card: CardDef, missing: string[]): GameCard {
  const { effects: _e, target: _t, counter: _c, ...rest } = card;
  return { source, status: 'EFFECT_UNMAPPED', missing, card: { ...rest, status: 'DATA_READY', pendingText: source.description || missing.join('、') } };
}
function draft(c: SourceCard, map: EffectMapping | undefined, ids: ReadonlySet<string>): GameCard {
  const type = c.type as CardType, unit = isUnitType(type), missing: string[] = [];
  const no = (why: string[]): GameCard => ({ source: c, card: null, status: 'DATA_IMPORTED', missing: why });
  if (!nations.has(c.nation)) missing.push(`遊戲沒有國家「${c.nation}」`);
  if (!(CARD_TYPES as readonly string[]).includes(type)) missing.push(`遊戲沒有兵種「${c.type}」`);
  if (!(RARITIES as readonly string[]).includes(c.rarity)) missing.push(`遊戲沒有稀有度「${c.rarity}」`);
  if (c.expansion === 'core') missing.push('系列代號 core 保留給內建卡');
  if (missing.length) return no(missing);

  const keywords: KeywordMap = {};
  for (const [k, v] of Object.entries(c.keywords)) if (isKeyword(k)) keywords[k] = v; else missing.push(`關鍵字「${k}」`);
  const art = map?.art ?? (c.image !== null && (c.image.startsWith('assets/cards/') || isImage(c.image)) ? c.image : undefined);
  const look = builtinLook(c.extra.look);
  const base: CardDef = {
    id: gameId(c.cardId), name: c.name, nation: c.nation, type, cost: c.cost, rarity: c.rarity as Rarity, set: c.expansion, status: 'DATA_READY',
    ...(unit ? { opCost: c.opCost ?? undefined, attack: c.attack ?? undefined, defense: c.defense ?? undefined, keywords: map?.keywords ?? keywords } as Partial<CardDef> : {}),
    ...(c.pool === 'derived' ? { token: true } : {}), ...(c.flavor ? { flavor: c.flavor } : {}), ...(art ? { art } : {}), ...(look ? { look } : {}),
  };
  const why = validateCard({ ...base, pendingText: '…' });
  if (why.length) return no(why);

  const fresh = map !== undefined && map.forDescription === c.description;
  if (fresh && map.keywords) missing.length = 0;
  if (map && !fresh) missing.push('來源改了效果說明，原本的效果對應要重新確認');
  if (!map) {
    if (c.extra.status === 'DATA_READY') missing.push(`來源標示效果未完成：${c.description || '沒有說明'}`);
    else if (!c.rules?.effects && c.description) missing.push(`效果「${c.description}」`);
    else if (!c.rules?.effects && !unit) missing.push('來源沒有提供效果');
  }
  if (missing.length) return unmapped(c, base, missing);
  const rules = fresh ? pick(map) : c.rules, status: EffectStatus = fresh ? map.status : 'EFFECT_IMPLEMENTED';
  return { source: c, status, missing: [], card: { ...base, status: TO_CARD[status], ...(rules ? relink(rules, ids) : {}) } };
}
/** 作品庫的作品不在卡牌資料裡，所以只能沿用內建的樣式、音效和特效 */
function builtinLook(raw: unknown): CardLook | undefined {
  const o = raw as CardLook | undefined, own = (r: unknown): boolean => typeof r === 'string' && (r === 'none' || r.startsWith('b_'));
  if (typeof o !== 'object' || o === null) return undefined;
  const keep = (m: unknown): Record<string, string> => Object.fromEntries(Object.entries((m ?? {}) as Record<string, string>).filter(([, v]) => own(v)));
  const sounds = keep(o.sounds), fx = keep(o.fx);
  const look: CardLook = { ...(own(o.style) && o.style ? { style: o.style } : {}), ...(Object.keys(sounds).length ? { sounds } : {}), ...(Object.keys(fx).length ? { fx } : {}) };
  return Object.keys(look).length ? look : undefined;
}
const pick = (m: EffectMapping): CardRules => ({ ...(m.effects ? { effects: m.effects } : {}), ...(m.target ? { target: m.target } : {}), ...(m.counter ? { counter: m.counter } : {}) });

/** 還缺哪些機制，和各有幾張卡在等，多的排前面 */
export function missingMechanics(cards: readonly GameCard[]): Array<{ what: string; cards: number }> {
  const n = new Map<string, number>();
  for (const c of cards) for (const m of new Set(c.missing)) n.set(m, (n.get(m) ?? 0) + 1);
  return [...n].map(([what, count]) => ({ what, cards: count })).sort((a, b) => b.cards - a.cards || (a.what < b.what ? -1 : 1));
}
