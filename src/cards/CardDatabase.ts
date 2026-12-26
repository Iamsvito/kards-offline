import type { CardDef } from './Card';

/** 唯讀的卡牌索引。引擎和介面都只透過它查卡。 */
export class CardDatabase {
  private readonly map = new Map<string, CardDef>();
  constructor(cards: Iterable<CardDef>) {
    for (const c of cards) {
      if (this.map.has(c.id)) throw new Error(`卡牌代號重複：${c.id}`);
      this.map.set(c.id, c);
    }
  }
  get(id: string): CardDef {
    const c = this.map.get(id);
    if (!c) throw new Error(`找不到卡牌：${id}`);
    return c;
  }
  find(id: string): CardDef | undefined { return this.map.get(id); }
  has(id: string): boolean { return this.map.has(id); }
  all(): CardDef[] { return [...this.map.values()]; }
  collectible(): CardDef[] { return this.all().filter((c) => !c.token); }
  /** 加入匯入的卡，回傳新的資料庫；同代號時以新的為準 */
  with(cards: Iterable<CardDef>): CardDatabase {
    const m = new Map(this.map);
    for (const c of cards) m.set(c.id, c);
    return new CardDatabase(m.values());
  }
}
