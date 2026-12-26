import data from './nations.json';

export interface NationDef { id: string; name: string; mark: string; role: 'main' | 'ally'; faction: string; color: string; motto: string }

/** 國家清單全部來自 nations.json，其他程式不寫死國家。 */
export class NationRegistry {
  private readonly map: Map<string, NationDef>;
  constructor(nations: NationDef[]) { this.map = new Map(nations.map((n) => [n.id, n])); }
  has(id: string): boolean { return this.map.has(id); }
  find(id: string): NationDef | undefined { return this.map.get(id); }
  get(id: string): NationDef {
    const n = this.map.get(id);
    if (!n) throw new Error(`未知的國家：${id}`);
    return n;
  }
  all(): NationDef[] { return [...this.map.values()]; }
  mains(): NationDef[] { return this.all().filter((n) => n.role === 'main'); }
  /** 同陣營的其他國家（主要國家也可以當盟國） */
  alliesOf(mainId: string): NationDef[] {
    const main = this.get(mainId);
    return this.all().filter((n) => n.id !== main.id && n.faction === main.faction);
  }
}
export const nations = new NationRegistry((data as { nations: NationDef[] }).nations);
