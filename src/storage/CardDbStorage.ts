import { readDb, readHistory, readMeta } from '../cards/sync/cardDb';
import type { CardDb, CardDbMeta, SyncHistory, SyncReport } from '../cards/sync/types';
import type { Store } from './Database';

export interface CardDbData { db: CardDb; meta: CardDbMeta; history: SyncHistory }
export interface Snapshot { data: CardDbData; /** 換到這版時，和前一版的差異 */ report: SyncReport | null }
interface SnapshotRow extends Snapshot { id: string }
interface PointerRow { id: 'active'; version: number; /** 上次看到的內附版本 */ bundled: number; lastChecked: number | null }
export const KEEP = 10;
const key = (v: number): string => `v-${v}`;

/**
 * 同步資料庫在瀏覽器裡的存法：每一版一筆，另外一筆記現在用哪一版。
 * 新版和指標在同一個交易裡寫入，所以不會停在寫到一半的狀態；還原只是改指標。
 */
export class CardDbStorage {
  private pointer: PointerRow = { id: 'active', version: 0, bundled: 0, lastChecked: null };
  constructor(private readonly store: Store) {}

  async open(bundled: CardDbData): Promise<{ active: Snapshot; versions: number[]; lastChecked: number | null; recovered: boolean }> {
    const fresh: Snapshot = { data: check(bundled), report: null }, v = bundled.db.version, row = await this.store.get<PointerRow>('carddb', 'active');
    let active: Snapshot | null = null, recovered = false;
    if (row) {
      this.pointer = row;
      // 遊戲更新後內附了更新的資料就換過去；玩家還原到舊版時，同一份內附資料不會又蓋回來
      if (!(v > row.bundled && v > row.version)) { try { active = await this.read(row.version); } catch { recovered = true; } }
    }
    if (!active) {
      active = fresh;
      try { await this.put(fresh, v); } catch { /* 存不進去就這次用記憶體裡的，不影響遊戲 */ }
    } else if (row && v > row.bundled) await this.setPointer({ bundled: v });
    return { active, versions: await this.versions(), lastChecked: this.pointer.lastChecked, recovered };
  }
  async active(): Promise<Snapshot> { return this.read(this.pointer.version); }
  async use(s: Snapshot): Promise<number[]> {
    check(s.data);
    await this.put(s, this.pointer.bundled);
    const all = await this.versions();
    for (const v of all.slice(KEEP)) if (v !== this.pointer.version) await this.store.remove('carddb', key(v));
    return all.slice(0, KEEP);
  }
  async switchTo(version: number): Promise<Snapshot> {
    const s = await this.read(version);
    await this.setPointer({ version });
    return s;
  }
  setChecked(lastChecked: number): Promise<void> { return this.setPointer({ lastChecked }); }
  async versions(): Promise<number[]> {
    return (await this.store.all<{ id: string }>('carddb')).flatMap((r) => (r.id.startsWith('v-') ? [Number(r.id.slice(2))] : [])).sort((a, b) => b - a);
  }
  private async put(s: Snapshot, bundled: number): Promise<void> {
    const pointer: PointerRow = { ...this.pointer, version: s.data.db.version, bundled }, row: SnapshotRow = { id: key(s.data.db.version), ...s };
    await this.store.putMany('carddb', [row, pointer]);
    this.pointer = pointer;
  }
  private async setPointer(p: Partial<PointerRow>): Promise<void> {
    const pointer = { ...this.pointer, ...p };
    await this.store.put('carddb', pointer);
    this.pointer = pointer;
  }
  private async read(version: number): Promise<Snapshot> {
    const r = await this.store.get<SnapshotRow>('carddb', key(version));
    if (!r) throw new Error(`這台裝置沒有第 ${version} 版`);
    return { data: check(r.data), report: r.report };
  }
}
function check(d: CardDbData): CardDbData {
  const meta = readMeta(d.meta);
  return { meta, db: readDb(d.db, meta), history: readHistory(d.history) };
}
