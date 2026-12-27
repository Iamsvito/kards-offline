import { describe, expect, it } from 'vitest';
import { addCard, autoFill, duplicateDeck, emptyDeck, exportDeck, importDeck, PRESET_DECKS, queryCards, removeCard, setAlly } from '../../src/deck/DeckBuilder';
import { validateDeck } from '../../src/deck/DeckValidator';
import { nations } from '../../src/nations/NationRegistry';
import { core, mk } from '../helpers';

const base = PRESET_DECKS[0]!;
describe('牌組', () => {
  it('現成牌組全部合法，五個主要國家都有', () => {
    for (const d of PRESET_DECKS) expect([d.id, validateDeck(d, core).errors]).toEqual([d.id, []]);
    expect(new Set(PRESET_DECKS.map((d) => d.main))).toEqual(new Set(nations.mains().map((n) => n.id)));
  });
  it('擋下張數、國家、盟國、總部、同名上限、衍生卡和未完成的卡', () => {
    const err = (over: object, db = core) => validateDeck({ ...base, ...over }, db).errors.join();
    expect(err({ cards: {} })).toContain('還差 39');
    expect(err({ cards: { ...base.cards, de_gren: 3 } })).toContain('多了');
    expect(err({ ally: 'poland' })).toContain('同陣營');
    expect(err({ main: 'finland' })).toContain('主要國家');
    expect(err({ hq: 'hq_su_1' })).toContain('總部');
    expect(err({ cards: { de_tiger: 2 } })).toContain('最多放 1 張');
    expect(err({ cards: { su_t34: 1 } })).toContain('不屬於');
    expect(err({ cards: { it_bers: 4, it_supply: 4, it_m13: 3, it_semo: 3 } })).toContain('盟國卡最多 12');
    expect(err({ cards: { tk_res: 1 } })).toContain('衍生');
    expect(err({ cards: { nope: 1 } })).toContain('找不到');
    expect(err({ cards: { wip: 1 } }, core.with([mk('wip', { status: 'DATA_READY' })]))).toContain('還沒完成');
  });
  it('加卡、減卡、換盟國、複製、自動補滿', () => {
    let d = emptyDeck('germany');
    d = addCard(d, 'de_tiger', core).deck;
    expect(addCard(d, 'de_tiger', core).reason).toContain('最多');
    expect(addCard(d, 'su_t34', core).reason).toContain('不屬於');
    d = addCard(setAlly(d, 'italy', core), 'it_bers', core).deck;
    expect(setAlly(d, null, core).cards).toEqual({ de_tiger: 1 });
    expect(removeCard(d, 'de_tiger').cards).toEqual({ it_bers: 1 });
    expect(duplicateDeck(d).id).not.toBe(d.id);
    for (const n of nations.mains()) expect(validateDeck(autoFill(emptyDeck(n.id), core), core).ok).toBe(true);
  });
  it('代碼來回轉換，壞代碼回傳 null', () => {
    for (const d of PRESET_DECKS) expect(importDeck(exportDeck(d))).toMatchObject({ name: d.name, main: d.main, ally: d.ally, hq: d.hq, cards: d.cards });
    for (const s of ['', 'PG1.', 'PG1.!!!', 'FD1.de--.001', 'PG1.W10']) expect(importDeck(s)).toBeNull();
  });
  it('搜尋、篩選、排序', () => {
    expect(queryCards(core, { nations: ['france'] }).every((c) => c.nation === 'france')).toBe(true);
    expect(queryCards(core, { text: '重甲' }).some((c) => c.id === 'de_tiger')).toBe(true);
    expect(queryCards(core, { types: ['countermeasure'] })).toHaveLength(core.all().filter((c) => c.type === 'countermeasure').length);
    const costs = queryCards(core, { sort: 'cost' }).map((c) => c.cost);
    expect(costs).toEqual([...costs].sort((a, b) => a - b));
    expect(queryCards(core, { cost: 7 }).every((c) => c.cost >= 7)).toBe(true);
  });
});
